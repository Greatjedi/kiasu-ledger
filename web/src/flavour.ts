/**
 * The only file that knows about the Ko-fi link. Vite replaces the env value
 * at build time, so `VITE_FLAVOUR=play` builds drop the URL, the label and
 * the whole dead branch. Never spell the URL or the word anywhere else.
 */
export const KOFI_URL: string | null =
  import.meta.env.VITE_FLAVOUR === "play" ? null : "https://ko-fi.com/greatjedi";

export const KOFI_LABEL: string | null = KOFI_URL ? "Buy me a kopi on Ko-fi" : null;