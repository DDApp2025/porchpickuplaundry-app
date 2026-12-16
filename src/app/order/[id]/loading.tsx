export default function Loading() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 space-y-4" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-5 w-40" />
      <div className="skeleton h-10 w-64" />
      <div className="skeleton h-56 w-full" />
      <div className="skeleton h-32 w-full" />
    </div>
  );
}
