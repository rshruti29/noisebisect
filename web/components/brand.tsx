/** Commits on a noisy line. The warm one is the change that moved the score. */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5 text-[1.05rem] font-semibold tracking-tight text-ink">
      <svg viewBox="0 0 32 32" width="28" height="28" className="size-7 shrink-0" aria-hidden="true">
        <path d="M4 11h6l6 0 6 11h6" fill="none" stroke="#7fd1c1" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="5" cy="11" r="3" fill="#d1e8e2" />
        <circle cx="16" cy="11" r="4.5" fill="#ffcb9a" />
        <circle cx="27" cy="22" r="3" fill="#7fd1c1" />
      </svg>
      NoiseBisect
    </span>
  );
}

export function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" className="size-[18px] shrink-0" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}
