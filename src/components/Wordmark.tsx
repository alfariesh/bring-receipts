import { navigate } from "../lib/router.ts";

export default function Wordmark({ className = "" }: { className?: string }) {
  return (
    <a
      href="/"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        navigate("/");
      }}
      className={`inline-flex items-center gap-2.5 font-mono text-[0.8125rem] font-bold tracking-[0.3em] ${className}`}
      aria-label="Receipts, home"
    >
      <svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true">
        <path d="M0 0h18v22l-3-2.2-3 2.2-3-2.2L6 22l-3-2.2L0 22z" fill="currentColor" />
        <path d="M4 6h10M4 10h10M4 14h5" stroke="var(--color-ink)" strokeWidth="1.6" />
      </svg>
      RECEIPTS
    </a>
  );
}
