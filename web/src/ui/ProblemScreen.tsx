import { problemCopy } from "../logic/viewModel";

/** The scan / not-PDF / unsupported screens, with their help content. */
export function ProblemScreen({
  kind,
  onChooseAnother,
}: {
  kind: "scan" | "notPdf" | "unsupported";
  onChooseAnother: () => void;
}) {
  const copy = problemCopy(kind);
  return (
    <>
      <header class="site-header">
        <span class="wordmark">Kiasu Ledger</span>
      </header>
      <main class="page page-narrow">
        <div class="intro">
          <h1>{copy.heading}</h1>
          <p class="lead">{copy.body}</p>
        </div>
        {kind === "scan" && (
          <section class="card help-card">
            <h2>How to get the right PDF</h2>
            <ol class="help-list">
              <li>Open the email your bank sent, or log in to internet banking.</li>
              <li>Download the statement PDF straight from there.</li>
              <li>Open that file here. No need to print or scan.</li>
            </ol>
          </section>
        )}
        {kind === "unsupported" && (
          <div class="ask-block">
            <a class="ask-link" href="https://github.com/Greatjedi/kiasu-ledger/issues">
              Ask for your bank on GitHub
            </a>
            <p class="ask-note">Please never attach a real statement. Describe the layout instead.</p>
          </div>
        )}
        <button type="button" class="btn btn-primary" onClick={onChooseAnother}>
          Choose another file
        </button>
      </main>
    </>
  );
}