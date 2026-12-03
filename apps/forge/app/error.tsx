"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page">
      <div className="state state-error" role="alert">
        <strong>This page failed to render.</strong>
        <p>
          {error.digest ? `Reference ${error.digest}. ` : ""}
          Check that the CAPFORGE API is running (<code>pnpm server</code>), then try again.
        </p>
        <button type="button" className="btn" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
