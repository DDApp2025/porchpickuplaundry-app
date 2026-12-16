export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-56 mb-5" />
      <div className="skeleton h-32 w-full mb-5" />
      <div className="skeleton h-24 w-full mb-5" />
      <div className="skeleton h-64 w-full" />
    </div>
  );
}
