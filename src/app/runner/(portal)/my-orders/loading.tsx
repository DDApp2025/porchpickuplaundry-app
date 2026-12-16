export default function Loading() {
  return (
    <div className="max-w-2xl" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-40 mb-4" />
      <div className="skeleton h-8 w-48 mb-4" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-28 w-full mb-3" />
      ))}
    </div>
  );
}
