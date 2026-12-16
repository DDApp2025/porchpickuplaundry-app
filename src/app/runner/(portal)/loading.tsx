export default function Loading() {
  return (
    <div className="max-w-2xl" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-48 mb-3" />
      <div className="skeleton h-5 w-72 mb-5" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-36 w-full mb-3" />
      ))}
    </div>
  );
}
