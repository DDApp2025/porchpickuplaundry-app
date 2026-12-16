export default function Loading() {
  return (
    <div className="max-w-2xl space-y-5" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-40" />
      <div className="skeleton h-72 w-full" />
      <div className="skeleton h-56 w-full" />
      <div className="skeleton h-40 w-full" />
    </div>
  );
}
