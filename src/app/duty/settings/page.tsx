import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dutyMonth, lotDutyInputs, monthWindow } from "@/lib/duty-return";
import { annualBeerDuty, hasAutomaticSprRates, productionYear, rateFields, verifiedRatesSchema } from "@/lib/duty-spr";
import { saveDutySettings } from "./actions";

const format = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 8 });

export default async function AnnualDutySettings({ searchParams }: { searchParams: Promise<{ year?: string; saved?: string; error?: string }> }) {
  const actor = await requireAdmin();
  if (!actor) notFound();
  const { companyId } = actor;
  const query = await searchParams;
  const current = productionYear(dutyMonth(new Date()));
  const requested = Number(query.year);
  const year = Number.isInteger(requested) && requested >= 2023 && requested <= current + 1 ? requested : current;
  const previousStart = monthWindow(`${year - 1}-02`).gte;
  const previousEnd = new Date(`${year}-02-01T00:00:00Z`);
  const [profile, registration, lots] = await Promise.all([
    prisma.dutyProductionYear.findUnique({ where: { companyId_year: { companyId, year } } }),
    prisma.dutyRegistration.findUnique({ where: { companyId } }),
    prisma.stockMovement.findMany({
      where: { companyId, type: "PRODUCE", batchId: { not: null }, createdAt: { gte: previousStart, lt: previousEnd } },
      select: { createdAt: true, quantity: true, dutyInputs: true },
    }),
  ]);
  let packagedHl = 0;
  let missing = 0;
  for (const lot of lots) {
    if (productionYear(dutyMonth(lot.createdAt)) !== year - 1) continue;
    const inputs = lotDutyInputs.safeParse(lot.dutyInputs).data;
    if (inputs?.abv == null || inputs.volumeL == null) { missing++; continue; }
    if (inputs.abv > 1.2) packagedHl += lot.quantity * inputs.volumeL * inputs.abv / 10000;
  }
  const verified = verifiedRatesSchema.safeParse(profile?.verifiedRates).data;
  return <div className="space-y-5">
    <header>
      <Link href="/duty" className="text-sm underline">Alcohol Duty</Link>
      <h1 className="mt-2 text-2xl font-semibold">Annual duty settings</h1>
    </header>
    {query.error && <p role="alert" className="rounded-lg border p-3 text-sm">{query.error}</p>}
    {query.saved && <p role="status" className="text-sm">Duty settings saved.</p>}
    <form className="flex items-end gap-2">
      <label className="grid gap-1 text-sm">Production year
        <select name="year" defaultValue={year} className="h-9 rounded-md border bg-background px-2">
          {Array.from({ length: current - 2021 }, (_, index) => current + 1 - index).map(option =>
            <option key={option} value={option}>February {option} – January {option + 1}</option>
          )}
        </select>
      </label>
      <Button variant="outline">View year</Button>
    </form>
    <section className="space-y-4 rounded-lg border p-4">
      <div>
        <h2 className="font-semibold">Small Producer Relief</h2>
        <p className="text-sm text-muted-foreground">Confirm figures for the producing premises and any connected premises. Use hectolitres of pure alcohol, including production recorded outside Hopper.</p>
      </div>
      <form action={saveDutySettings} className="grid gap-3 text-sm">
        <input type="hidden" name="year" value={year} />
        <label>Previous year actual or annualised production (hL pure alcohol)
          <Input name="previousActualHl" type="number" step="any" min="0" required defaultValue={profile?.previousActualHl.toString()} />
        </label>
        <p className="text-muted-foreground">Hopper recorded {format.format(packagedHl)} hL of pure alcohol in packaged stock from February {year - 1} to January {year}{missing > 0 ? `, with ${missing} lots missing ABV or volume` : ""}. Check this against your full production records.</p>
        <label>This year’s production estimate (hL pure alcohol)
          <Input name="currentEstimateHl" type="number" step="any" min="0" required defaultValue={profile?.currentEstimateHl.toString()} />
        </label>
        <label className="grid gap-1">Relief eligibility
          <select name="claimRelief" required defaultValue={profile ? (profile.claimRelief ? "yes" : "no") : ""} className="h-9 rounded-md border bg-background px-2">
            <option value="" disabled>Confirm eligibility</option>
            <option value="yes">Eligible for Small Producer Relief</option>
            <option value="no">Apply full rates</option>
          </select>
        </label>
        <a className="underline" href="https://www.gov.uk/guidance/check-if-youre-eligible-for-small-producer-relief-on-alcohol-duty">Check HMRC eligibility, including beer made under licence</a>
        {!hasAutomaticSprRates(year) && <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-1 font-medium">Verified reduced rates (£ per litre of pure alcohol)</legend>
          <p className="text-muted-foreground sm:col-span-2">For this year, enter the applicable eligible beer rates once using the <a className="underline" href="https://www.gov.uk/guidance/find-out-your-alcohol-duty-rates-if-youre-eligible-for-small-producer-relief">HMRC calculator</a>. Leave unused categories blank.</p>
          {rateFields.map(([key, label]) => <label key={key}>{label}<Input name={key} type="number" step="0.01" min="0" max="100" defaultValue={verified?.[key]} /></label>)}
        </fieldset>}
        {profile?.claimRelief && hasAutomaticSprRates(year) && <p className="text-muted-foreground">Calculated rates for 3.5–8.4% beer · £{annualBeerDuty(`${year}-02`, 4, false, profile).rate.toFixed(2)} standard · £{annualBeerDuty(`${year}-02`, 4, true, profile).rate.toFixed(2)} draught per litre of pure alcohol.</p>}
        {profile && <p className="text-muted-foreground">Last confirmed by {profile.confirmedBy} on {profile.confirmedAt.toLocaleDateString("en-GB", { timeZone: "Europe/London" })}.</p>}
        <div><Button name="action" value="annual">Confirm annual figures</Button></div>
      </form>
    </section>
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-semibold">HMRC registration</h2>
      <form action={saveDutySettings} className="grid gap-3 text-sm sm:grid-cols-2">
        <input type="hidden" name="year" value={year} />
        <label>APPA ID<Input name="appaId" maxLength={15} defaultValue={registration?.appaId ?? ""} /></label>
        <label>Brewer’s account number<Input name="brewerAccount" maxLength={100} defaultValue={registration?.brewerAccount ?? ""} /></label>
        <label>Beer duty reference<Input name="dutyReference" maxLength={100} defaultValue={registration?.dutyReference ?? ""} /></label>
        <label>VAT number<Input name="vatNumber" maxLength={100} defaultValue={registration?.vatNumber ?? ""} /></label>
        <div><Button name="action" value="registration" variant="outline">Save registration</Button></div>
      </form>
    </section>
  </div>;
}
