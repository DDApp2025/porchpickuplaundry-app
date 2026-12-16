export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-64 mb-5" />
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-24" />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-32 w-full mb-3" />
      ))}
    </div>
  );
}
