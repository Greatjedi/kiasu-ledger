import { KOFI_LABEL, KOFI_URL } from "../flavour";

/**
 * The About screen: the same narrow centred column as the start screen,
 * three white-card sections and (outside the play flavour) the Ko-fi row.
 */
export function AboutScreen({ onBack }: { onBack: () => void }) {
  return (
    <>
      <header class="site-header about-header">
        <div class="header-left">
          <button type="button" class="icon-back" aria-label="Back" onClick={onBack}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <span class="wordmark">About</span>
        </div>
      </header>
      <main class="page page-narrow about-page">
        <h1>No catch one.</h1>
        <section class="card about-card">
          <div class="about-section">
            <h2>Your statement stays here</h2>
            <p class="about-body">Everything runs on this device. No server, no account, no tracking.</p>
          </div>
          <div class="about-section">
            <h2>Open source</h2>
            <p class="about-body">
              Read every line on <a href="https://github.com/Greatjedi/kiasu-ledger">GitHub</a>. Licensed AGPL-3.0.
            </p>
          </div>
          <div class="about-section">
            <h2>Thanks to</h2>
            <p class="about-body">
              Bank layouts ported from <a href="https://github.com/benjamin-awd/monopoly">monopoly</a> by benjamin-awd (AGPL-3.0).
            </p>
          </div>
        </section>
        {KOFI_URL !== null && KOFI_LABEL !== null && (
          <a
            class="kofi-card"
            href={KOFI_URL}
            aria-label={KOFI_LABEL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg class="kofi-icon" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
              <path d="M7 14h18v8a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7z" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M25 16h2a3 3 0 0 1 0 6h-2" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M12 6c0 2 2 2 2 4M18 6c0 2 2 2 2 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
            <span class="kofi-text" aria-hidden="true">
              <span class="kofi-title">{KOFI_LABEL}</span>
              <span class="kofi-sub">Totally optional. Unlocks nothing.</span>
            </span>
          </a>
        )}
        <p class="about-foot mono">Kiasu Ledger v0.1 · reads DBS, POSB</p>
      </main>
    </>
  );
}