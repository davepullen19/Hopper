import Link from "next/link";
import { requireWebUser } from "@/lib/auth";
import { listClosedBatches } from "@/lib/batch-history";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BatchesNavigation } from "../batches-navigation";
import { ClosedBatchesTable } from "../closed-batches-table";

const pageSize = 25;

export default async function BatchHistoryPage({ searchParams }: {
  searchParams: Promise<{ page?: string; q?: string }>;
}) {
  const { companyId } = await requireWebUser();
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1_000_000 ? requestedPage : 1;
  const rows = await listClosedBatches(companyId, { limit: pageSize + 1, offset: (page - 1) * pageSize, search });

  function href(page: number) {
    const query = new URLSearchParams({ page: String(page) });
    if (search) query.set("q", search);
    return `/batches/history?${query}`;
  }

  return (
    <div>
      <PageHeader title="Batches" description="Completed and dumped batches, newest first."
        action={<Link href="/settings/brewery" className="text-sm underline">Tanks &amp; QR labels</Link>} />
      <BatchesNavigation active="history" />
      <form className="mb-4 flex flex-wrap gap-2" action="/batches/history">
        <Input type="search" name="q" aria-label="Search batch history" placeholder="Search by code, recipe or nickname" maxLength={100} defaultValue={search} className="w-64 max-w-full" />
        <Button variant="outline">Search</Button>
      </form>
      <ClosedBatchesTable batches={rows.slice(0, pageSize)} empty={search ? "No batches match your search." : "No closed batches on this page."} />
      {(page > 1 || rows.length > pageSize) && (
        <nav aria-label="History pages" className="mt-4 flex items-center justify-end gap-3 text-sm">
          {page > 1 && <Button asChild variant="outline"><Link href={href(page - 1)}>Previous</Link></Button>}
          <span className="text-muted-foreground">Page {page}</span>
          {rows.length > pageSize && <Button asChild variant="outline"><Link href={href(page + 1)}>Next</Link></Button>}
        </nav>
      )}
    </div>
  );
}
