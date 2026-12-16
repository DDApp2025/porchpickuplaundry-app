export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton h-9 w-40 mb-5" />
      <div className="skeleton h-24 w-full mb-5" />
      <div className="skeleton h-96 w-full" />
    </div>
  );
}
