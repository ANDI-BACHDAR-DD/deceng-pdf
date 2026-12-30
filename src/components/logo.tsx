/** A page whose corner is folded over, in the shape of a D. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M12 3h4.5a13 13 0 0 1 0 26H7a3 3 0 0 1-3-3V11Z" fill="#F43F5E" />
      <path d="M12 3v5a3 3 0 0 1-3 3H4Z" fill="#FDA4AF" />
      <path d="M12.5 16h4a3.5 3.5 0 0 1 0 7h-4Z" fill="#22030A" />
    </svg>
  );
}
