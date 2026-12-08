import { readingText } from "../logic/viewModel";

/** The waiting screen while the PDF is being read, page by page. */
export function ReadingScreen({ page, total }: { page: number | null; total: number | null }) {
  return (
    <>
      <header class="site-header">
        <span class="wordmark">Kiasu Ledger</span>
      </header>
      <main class="page page-narrow reading-page">
        <h1 class="reading-text">{readingText(page, total)}</h1>
      </main>
    </>
  );
}