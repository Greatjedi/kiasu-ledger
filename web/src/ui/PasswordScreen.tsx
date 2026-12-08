import { useState } from "preact/hooks";

/**
 * The password screen: shown when the PDF is encrypted (or the typed
 * password was wrong). Retries run on the bytes already in memory.
 */
export function PasswordScreen({
  fileName,
  reason,
  onUnlock,
  onChooseDifferent,
}: {
  fileName: string;
  reason: "needed" | "incorrect";
  onUnlock: (password: string) => void;
  onChooseDifferent: () => void;
}) {
  const [password, setPassword] = useState("");
  const wrong = reason === "incorrect";

  return (
    <>
      <header class="site-header">
        <span class="wordmark">Kiasu Ledger</span>
      </header>
      <main class="page page-narrow">
        <div class="file-card">
          <svg class="file-card-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4" y="10" width="16" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2" />
          </svg>
          <span class="file-name">{fileName}</span>
        </div>
        <div class="intro">
          <h1>This one got password.</h1>
          <p class="lead">
            Banks often lock statement PDFs. It's usually part of your NRIC plus your
            birth date. Check the email your bank sent if unsure.
          </p>
        </div>
        <form
          class="card pw-card"
          onSubmit={(e) => {
            e.preventDefault();
            onUnlock(password);
          }}
        >
          <label class="pw-label" for="pdf-password">PDF password</label>
          <input
            id="pdf-password"
            class="pw-input"
            type="password"
            autocomplete="off"
            value={password}
            aria-invalid={wrong ? "true" : undefined}
            aria-describedby={wrong ? "pw-error" : undefined}
            onInput={(e) => setPassword(e.currentTarget.value)}
          />
          {wrong && (
            <p id="pw-error" class="pw-error" role="alert">
              <strong>Cannot open leh.</strong> That password didn't work. Try again; nothing is sent anywhere.
            </p>
          )}
          <button type="submit" class="btn btn-primary">Unlock and check</button>
        </form>
        <button type="button" class="btn-link" onClick={onChooseDifferent}>
          Choose a different file
        </button>
      </main>
    </>
  );
}