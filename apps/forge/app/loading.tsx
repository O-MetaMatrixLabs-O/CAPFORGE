export default function Loading() {
  return (
    <div className="page" aria-busy="true">
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-block" />
      <div className="skeleton skeleton-block" />
      <span className="sr-only" role="status">
        Loading…
      </span>
    </div>
  );
}
