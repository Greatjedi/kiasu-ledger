import { useRef, useState } from "preact/hooks";
import type { JSX } from "preact";

/** The landing screen: headline, drop zone, trust chips and the footnote. */
export function StartScreen({ onFile, onAbout }: { onFile: (file: File) => void; onAbout: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  function onDrop(e: JSX.TargetedDragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files[0];
    if (file) onFile(file);
  }

  return (
    <>
      <header class="site-header">
        <span class="wordmark">Kiasu Ledger</span>
        <button type="button" class="btn-link about-link" onClick={onAbout}>About</button>
      </header>
      <main class="page page-narrow">
        <div class="intro">
          <h1>Every cent tally or not? Check here.</h1>
          <p class="lead">
            Drop in your bank's PDF. We add up every line and give you CSV or OFX.
            Your statement doesn't go anywhere one.
          </p>
        </div>
        <div
          class={dragOver ? "dropzone dragover" : "dropzone"}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <button type="button" class="btn btn-primary" onClick={() => inputRef.current?.click()}>
            Choose a statement
          </button>
          <p class="drop-hint">or drop the PDF here</p>
          <input
            ref={inputRef}
            type="file"
            class="visually-hidden"
            accept="application/pdf,.pdf"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) onFile(file);
            }}
          />
        </div>
        <ul class="pill-row">
          <li class="pill">Stays on your device</li>
          <li class="pill">Checked to the cent</li>
          <li class="pill">No ads, no sign-up, no nonsense</li>
        </ul>
        <p class="foot-note">Can read DBS and POSB now. OCBC and UOB coming soon.</p>
      </main>
    </>
  );
}