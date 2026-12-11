export function PlaceholderBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-[8px] border border-[var(--warn-text)]/30 bg-[var(--warn-bg)] px-2 py-0.5 text-[13px] font-semibold text-[var(--warn-text)]">
      [PLACEHOLDER: {label}]
    </span>
  );
}
