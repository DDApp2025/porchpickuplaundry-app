export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="max-w-3xl">
      <div className="skeleton h-9 w-40 mb-5" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton h-40 w-full mb-4" />
      ))}
    </div>
  );
}
