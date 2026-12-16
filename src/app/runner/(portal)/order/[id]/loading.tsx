export default function Loading() {
  return (
    <div className="max-w-2xl space-y-4" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-56" />
      <div className="skeleton h-24 w-full" />
      <div className="skeleton h-44 w-full" />
      <div className="skeleton h-28 w-full" />
    </div>
  );
}
