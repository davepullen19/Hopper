import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { prisma } from "@/lib/db";
import { isAdminRole, requireWebUser } from "@/lib/auth";
import { dutyDay, dutyMonth, dutyTotals, lotDutyInputs, monthField } from "@/lib/duty-return";
import { productionYear } from "@/lib/duty-spr";
import { dutyDispatches, ordersWithoutFullDispatch } from "@/lib/duty-data";
import { printablePackagingLotWhere } from "@/lib/traceability";
import { updateDuty } from "./actions";

const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", dateStyle: "medium" });
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";
const treatments = { STANDARD: "Standard duty", DRAUGHT: "Draught Relief", ALREADY_PAID: "Already duty paid", SUSPENDED: "Moved under duty suspension", EXPORT: "Export under duty suspension" };

export default async function DutyPage({ searchParams }: { searchParams: Promise<{ month?: string; error?: string }> }) {
  const actor = await requireWebUser();
  if (!isAdminRole(actor.role)) notFound();
  const { companyId } = actor;
  const query = await searchParams;
  const current = dutyMonth(new Date());
  const month = monthField.safeParse(query.month).data ?? current;
  const year = productionYear(current);
  const [rows, saved, legacy, orders, lots, unmatchedOrders, profile, registration] = await Promise.all([
    dutyDispatches(prisma, companyId, month),
    prisma.dutyReturn.findUnique({ where: { companyId_month: { companyId, month } } }),
    prisma.dutyRecord.aggregate({ where: { companyId }, _count: true, _sum: { dutyAmount: true } }),
    month === current ? prisma.order.findMany({ where: { companyId, status: "ALLOCATED" }, select: { id: true, orderNumber: true }, orderBy: { orderNumber: "asc" } }) : [],
    month === current ? prisma.stockMovement.findMany({
      where: { companyId, ...printablePackagingLotWhere },
      select: { id: true, quantity: true, batch: { select: { code: true } }, inventoryItem: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }) : [],
    ordersWithoutFullDispatch(prisma, companyId, month),
    prisma.dutyProductionYear.findUnique({ where: { companyId_year: { companyId, year } } }),
    prisma.dutyRegistration.findUnique({ where: { companyId } }),
  ]);
  const snapshot = saved?.snapshot as { totals: ReturnType<typeof dutyTotals>; registration?: typeof registration;
    rows: { id: string; date: string; orderId: string; order: string; customer: string; product: string | null; batch: string | null; lotId: string; quantity: number; review: NonNullable<(typeof rows)[number]["review"]> }[];
  } | undefined;
  const details = saved ? snapshot?.registration : registration;
  const totals = snapshot?.totals ?? dutyTotals(rows.flatMap(row => row.review && !row.calculationIssue ? [{ quantity: row.quantity, review: row.review }] : []));
  const pending = rows.filter(row => !row.review || row.calculationIssue).length;
  const nextMonth = new Date(month + "-01T12:00:00Z");
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  nextMonth.setUTCDate(15);
  const fileBy = date.format(nextMonth);
  nextMonth.setUTCDate(25);

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">Alcohol Duty</h1>
        <p className="text-sm text-muted-foreground">UK beer · File by {fileBy} · Pay by {date.format(nextMonth)}</p></div>
      <form className="flex items-end gap-2">
        <label className="text-sm">Return month<Input name="month" type="month" defaultValue={month} required /></label>
        <Button variant="outline">View return</Button>
      </form>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
      <span>{profile ? `Production year ${year}–${year + 1} confirmed` : `Confirm annual duty figures for February ${year} to January ${year + 1}`}</span>
      <Link className="underline" href="/duty/settings">Annual duty settings</Link>
    </div>
    {details && <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {([["APPA ID", details.appaId], ["Brewer’s account", details.brewerAccount], ["Duty reference", details.dutyReference], ["VAT number", details.vatNumber]] as const).map(([label, value]) => value && <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    {query.error && <p role="alert" className="rounded-md border p-3 text-sm">{query.error}</p>}
    <section className="rounded-lg border p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-semibold">{saved ? "Reviewed total" : "Draft duty total"}</h2>
          <p className="text-2xl font-semibold">{money.format(totals.reduce((sum, line) => sum + Number(line.amount), 0))}</p></div>
        <p className="text-sm text-muted-foreground">{saved?.paidAt ? "Paid" : saved?.filedAt ? "Filed" : saved ? "Frozen" : `${pending} dispatches need review`}</p>
      </div>
      {totals.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr>{["Tax code", "Litres", "Pure alcohol (L)", "Rate / L", "Duty"].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
        <tbody>{totals.map(line => <tr className="border-t" key={line.taxCode + "/" + line.rate}>
          <td className="p-2">{line.taxCode}</td><td>{line.litres}</td><td>{line.lpa}</td><td>{money.format(line.rate)}</td><td>{money.format(Number(line.amount))}</td>
        </tr>)}</tbody>
      </table></div> : <p className="text-sm text-muted-foreground">No payable movements have been included.</p>}
      {saved ? <div className="space-y-2 text-sm">
        <p>Frozen by {saved.reviewedBy} on {date.format(saved.reviewedAt)}.</p>
        {saved.filedAt && <p>Filed {date.format(saved.filedAt)} · {saved.filingReference}</p>}
        {saved.paidAt && <p>Payment recorded {date.format(saved.paidAt)}</p>}
        <a className="underline" href={`/duty/export?month=${month}`}>Download reviewed return</a>
        {!saved.filedAt && <form action={updateDuty}>
          <input type="hidden" name="month" value={month} />
          <Button name="action" value="reopen" variant="ghost">Reopen draft</Button>
        </form>}
        {!saved.paidAt && <form action={updateDuty} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="month" value={month} />
          {!saved.filedAt && <label>HMRC submission reference<Input name="reference" required maxLength={150} /></label>}
          <Button name="action" value={saved.filedAt ? "pay" : "file"} variant="outline">{saved.filedAt ? "Record payment" : "Record filing"}</Button>
        </form>}
      </div> : month < current && pending === 0 && <form action={updateDuty} className="space-y-2 text-sm">
        <input type="hidden" name="month" value={month} />
        <label className="flex items-start gap-2"><input type="checkbox" name="reconciled" required /> I checked the dispatches, any releases outside Hopper, and any corrections against the brewery records.</label>
        {unmatchedOrders.length > 0 && <label>Reconciliation note<Input name="reconciliation" required maxLength={2000} /></label>}
        <Button variant="outline" name="action" value="freeze">Freeze reviewed figures</Button>
      </form>}
    </section>
    {!saved && orders.length > 0 && lots.length > 0 && <details className="rounded-lg border p-4">
      <summary className="cursor-pointer font-medium">Record a lot leaving the brewery</summary>
      <form action={updateDuty} className="mt-3 flex flex-wrap items-end gap-3 text-sm">
        <input type="hidden" name="month" value={month} />
        <input type="hidden" name="dispatchId" value={randomUUID()} />
        <label className="grid gap-1">Allocated order<select name="orderId" className={selectClass} required defaultValue="">
          <option value="" disabled>Choose order</option>{orders.map(order => <option key={order.id} value={order.id}>{order.orderNumber}</option>)}
        </select></label>
        <label className="grid gap-1">Packaging lot<select name="lotId" className={selectClass + " max-w-80"} required defaultValue="">
          <option value="" disabled>Choose lot</option>{lots.map(lot => <option key={lot.id} value={lot.id}>{lot.batch?.code} · {lot.inventoryItem.name} · {lot.id.slice(-8)}</option>)}
        </select></label>
        <label>Units<Input name="quantity" type="number" min="1" step="1" required /></label>
        <Button name="action" value="dispatch">Record dispatch now</Button>
      </form>
    </details>}
    {unmatchedOrders.length > 0 && <section className="rounded-lg border p-4 space-y-2 text-sm">
      <h2 className="font-semibold">Fulfilled orders with missing lot dispatches</h2>
      <p className="text-muted-foreground">Orders last updated in this month. Check when and how these units left the brewery before relying on the total.</p>
      <ul className="flex flex-wrap gap-3">{unmatchedOrders.map(order => <li key={order.id}><Link className="underline" href={`/orders/${order.id}`}>{order.orderNumber}</Link></li>)}</ul>
    </section>}
    <section className="space-y-3">
      <h2 className="font-semibold">Dispatch breakdown</h2>
      <p className="text-sm text-muted-foreground">This view uses recorded lot dispatches. Packaging, allocating stock and marking an order fulfilled do not create a duty point.</p>
      {!(snapshot?.rows ?? rows).length && <p className="rounded-lg border p-4 text-sm text-muted-foreground">No recorded lot dispatches for this month. Check for releases outside Hopper before treating this as a nil return.</p>}
      {snapshot?.rows.map(row => <div key={row.id} className="rounded-lg border p-3 text-sm">
        <p className="font-medium">{row.quantity} × {row.product ?? "Product"} · {row.order} · {date.format(new Date(row.date))}</p>
        <p className="text-muted-foreground">{row.customer} · {row.batch} · Lot {row.lotId.slice(-8)} · {treatments[row.review.treatment]} · {row.review.taxCode ? money.format(row.review.rate) + "/L pure alcohol" : "No payable duty"}</p>
      </div>)}
      {!saved && rows.map(row => {
        const inputs = lotDutyInputs.safeParse(row.lot.dutyInputs).data;
        return <details key={row.id} className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            {row.quantity} × {row.lot.inventoryItem.product?.name ?? "Product"} · {row.order.orderNumber} · {date.format(row.createdAt)}
            <span className="ml-2 text-muted-foreground">{row.review && !row.calculationIssue ? treatments[row.review.treatment] : "Needs review"}</span>
          </summary>
          <p className="mt-2 text-sm text-muted-foreground">{row.order.customer.name} · <Link className="underline" href={`/orders/${row.orderId}`}>Order</Link>
            {row.lot.batch && <> · <Link className="underline" href={`/batches/${row.lot.batch.id}/packaging`}>{row.lot.batch.code}</Link></>} · Lot {row.lotId.slice(-8)}</p>
          {row.calculationIssue && <p role="status" className="mt-2 text-sm">{row.calculationIssue}</p>}
          {row.review && !row.calculationIssue && <p className="mt-2 text-sm">{row.review.effectiveAbv}% ABV · {row.review.volumeL} L per unit · {row.review.taxCode ? `Code ${row.review.taxCode} · ${money.format(row.review.rate)}/L pure alcohol · ` : ""}{row.review.evidence}</p>}
          {!saved && <form className="mt-3 grid gap-3 sm:grid-cols-3 text-sm" action={updateDuty}>
            <input type="hidden" name="month" value={month} /><input type="hidden" name="dispatchId" value={row.id} />
            <label className="grid gap-1">Treatment<select name="treatment" className={selectClass} required defaultValue={row.review?.treatment ?? ""}>
              <option value="" disabled>Choose treatment</option>{Object.entries(treatments).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>Duty ABV (%)<Input name="abv" type="number" step="any" min="0" max="100" required defaultValue={row.review?.abv ?? inputs?.abv ?? undefined} /></label>
            <label>Dutiable litres per unit<Input name="volumeL" type="number" step="any" min="0.0001" required defaultValue={row.review?.volumeL ?? inputs?.volumeL ?? undefined} /></label>
            <label>Container capacity (draught only)<Input type="number" name="capacityL" step="any" min="0" defaultValue={row.review?.capacityL || undefined} /></label>
            <label>Production date<Input name="producedOn" type="date" defaultValue={row.review?.producedOn ?? dutyDay(row.lot.createdAt)} /></label>
            <label className="grid gap-1">Small Producer Relief<select name="reliefMethod" className={selectClass} defaultValue={row.review?.reliefMethod ?? "ANNUAL"}>
              <option value="ANNUAL">Use confirmed production year</option>
              <option value="FULL">Full rate · stock ineligible for SPR</option>
            </select></label>
            <label>Evidence / source<Input name="evidence" required maxLength={500} placeholder="Label, dispatch record or approval reference" defaultValue={row.review?.evidence} /></label>
            <div><Button name="action" value="review">Save duty review</Button></div>
          </form>}
        </details>;
      })}
    </section>
    {legacy._count > 0 && <details className="rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium">Historical packaging estimates</summary>
      <p className="mt-2 text-muted-foreground">{legacy._count} estimates · {money.format(legacy._sum.dutyAmount ?? 0)} across all months. Excluded from the dispatch-based return. Reconcile the duty status of opening stock when reviewing its dispatch.</p>
    </details>}
  </div>;
}
