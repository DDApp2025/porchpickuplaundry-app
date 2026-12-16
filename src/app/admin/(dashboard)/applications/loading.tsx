export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-64 mb-5" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton h-20 w-full mb-3" />
      ))}
    </div>
  );
}
