// Loading placeholders built on the .skeleton class in globals.css. Use them in loading.tsx files.

export function LineSkeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card space-y-3" aria-hidden="true">
      <div className="skeleton h-5 w-1/3" />
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={`skeleton h-4 ${i === lines - 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-20 w-full" />
      ))}
    </div>
  );
}

export function StatGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 grid-cols-2 lg:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card space-y-2">
          <div className="skeleton h-3 w-1/2" />
          <div className="skeleton h-7 w-2/3" />
        </div>
      ))}
    </div>
  );
}

/**
 * Full-page loading state: heading bar plus a list. Pass label (for example t("loading") from the page's
 * namespace) so screen readers hear it in the visitor's language; English by default.
 */
export function PageSkeleton({ rows = 4, stats = false, label = "Loading" }: { rows?: number; stats?: boolean; label?: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="space-y-5">
      <div className="skeleton h-9 w-64" />
      {stats ? <StatGridSkeleton /> : null}
      <ListSkeleton rows={rows} />
    </div>
  );
}
