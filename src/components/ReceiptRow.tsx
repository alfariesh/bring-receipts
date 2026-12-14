import type { Evidence } from "../../shared/types.ts";
import { kindLabel, num, reference, shortDate } from "../lib/format.ts";

/** One line of proof: what it is, where it lives, how big it was, when it landed. */
export default function ReceiptRow({ evidence, index }: { evidence: Evidence; index?: number }) {
  const size =
    evidence.additions !== undefined || evidence.deletions !== undefined
      ? `+${num(evidence.additions ?? 0)} −${num(evidence.deletions ?? 0)}`
      : evidence.state === "merged"
        ? "MERGED"
        : evidence.kind === "review"
          ? "REVIEWED"
          : "";

  const body = (
    <>
      <span className="flex min-w-0 items-baseline gap-2">
        {index !== undefined && <span className="shrink-0 opacity-45">{String(index).padStart(2, "0")}</span>}
        <span className="shrink-0 font-semibold">{kindLabel(evidence)}</span>
        <span className="min-w-0 truncate opacity-70">{reference(evidence)}</span>
        <span className="leader max-sm:hidden" />
        {size && <span className="shrink-0 tabular-nums opacity-70 max-sm:ml-auto">{size}</span>}
        {evidence.kind !== "repo" && <span className="shrink-0 tabular-nums opacity-70 max-sm:hidden">{shortDate(evidence.date)}</span>}
        {evidence.url && (
          <span className="shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true">
            ↗
          </span>
        )}
      </span>
      <span className="mt-0.5 block truncate font-sans text-[0.8125rem] normal-case tracking-normal opacity-80">
        {evidence.title}
      </span>
    </>
  );

  const className =
    "group block rounded-[2px] px-2 py-1.5 -mx-2 font-mono text-[0.6875rem] uppercase tracking-[0.08em] transition-colors";

  return evidence.url ? (
    <a href={evidence.url} target="_blank" rel="noopener noreferrer" className={`${className} hover:bg-marker hover:text-ink`}>
      {body}
    </a>
  ) : (
    <div className={className}>{body}</div>
  );
}
