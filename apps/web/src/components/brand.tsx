export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="edumind-brand" aria-label="EduMind AI">
      <svg width="38" height="38" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
        <path d="M2 12Q12 13 18.5 20V36Q11 30 2 29ZM38 12Q28 13 21.5 20V36Q29 30 38 29Z" />
        <path fill="#ffb16e" d="M20 1Q21 9 29 10Q21 11 20 19Q19 11 11 10Q19 9 20 1Z" />
      </svg>
      {!compact && <span>EduMind AI</span>}
    </span>
  );
}
