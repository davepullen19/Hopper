export default function Loading() {
  return (
    <div role="status">
      <span className="sr-only">Loading page</span>
      <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
        <div className="space-y-2">
          <div className="h-7 w-36 rounded bg-muted" />
          <div className="h-4 w-52 rounded bg-muted" />
        </div>
        <div className="space-y-4 rounded-lg border bg-card p-5">
          <div className="h-4 w-2/5 rounded bg-muted" />
          <div className="h-4 w-3/5 rounded bg-muted" />
          <div className="h-4 w-1/2 rounded bg-muted" />
        </div>
      </div>
    </div>
  );
}
