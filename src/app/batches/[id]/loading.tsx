export default function BatchSectionLoading() {
  return (
    <div className="space-y-4 rounded-md border p-5" role="status">
      <p className="text-sm text-muted-foreground">Loading batch details…</p>
      <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
        <div className="h-4 w-32 rounded bg-muted" />
        <div className="h-4 w-2/3 rounded bg-muted" />
        <div className="h-4 w-1/2 rounded bg-muted" />
      </div>
    </div>
  );
}
