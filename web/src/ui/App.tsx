/**
 * The app's state machine: start → reading → (result | password | problem).
 * The chosen file's bytes stay in memory so the password screen can retry;
 * nothing is stored and nothing leaves the device.
 */
import { useRef, useState } from "preact/hooks";
import type { ParsedStatement } from "../../../packages/bank-parsers/src/index";
import { processPdf } from "../logic/process";
import { pdfjs } from "../pdf";
import { demoBig, demoClosing, demoEmpty, demoMismatch, demoPasswordFileName, demoResult, demoWarnings } from "../demo";
import { StartScreen } from "./StartScreen";
import { ReadingScreen } from "./ReadingScreen";
import { PasswordScreen } from "./PasswordScreen";
import { ProblemScreen } from "./ProblemScreen";
import { ResultScreen } from "./ResultScreen";
import { AboutScreen } from "./AboutScreen";

type Screen =
  | { name: "start" }
  | { name: "reading"; page: number | null; total: number | null }
  | { name: "result"; parsed: ParsedStatement[]; index: number }
  | { name: "password"; reason: "needed" | "incorrect" }
  | { name: "problem"; kind: "scan" | "notPdf" | "unsupported" };

/** The lowercase ?demo= value, or null. The URL does not change during a session. */
function demoQuery(): string | null {
  return new URLSearchParams(window.location.search).get("demo")?.toLowerCase() ?? null;
}

/** The screen a ?demo= query asks for, or null when there is no demo. */
function demoScreen(query: string | null): Screen | null {
  const q = query;
  switch (q) {
    case "result": return { name: "result", parsed: [demoResult()], index: 0 };
    case "mismatch": return { name: "result", parsed: [demoMismatch()], index: 0 };
    case "closing": return { name: "result", parsed: [demoClosing()], index: 0 };
    case "empty": return { name: "result", parsed: [demoEmpty()], index: 0 };
    case "warnings": return { name: "result", parsed: [demoWarnings()], index: 0 };
    case "big": return { name: "result", parsed: demoBig(), index: 0 };
    case "about": return { name: "start" };
    case "password": return { name: "password", reason: "incorrect" };
    case "scan": return { name: "problem", kind: "scan" };
    case "notpdf": return { name: "problem", kind: "notPdf" };
    case "unsupported": return { name: "problem", kind: "unsupported" };
    case "reading": return { name: "reading", page: 2, total: 5 };
    default: return null;
  }
}

export function App() {
  const [screen, setScreen] = useState<Screen>(() => demoScreen(demoQuery()) ?? { name: "start" });
  const [fileName, setFileName] = useState("");
  const [showAbout, setShowAbout] = useState(() => demoQuery() === "about");
  const bytes = useRef<Uint8Array | null>(null);
  const demo = demoQuery() !== null;

  function backToStart() {
    setScreen({ name: "start" });
  }

  async function run(data: Uint8Array, password?: string) {
    setScreen({ name: "reading", page: null, total: null });
    const outcome = await processPdf(pdfjs, data, {
      password,
      onProgress: (page, total) => setScreen({ name: "reading", page, total }),
    });
    switch (outcome.kind) {
      case "result":
        setScreen({ name: "result", parsed: outcome.parsed, index: 0 });
        break;
      case "password":
        setScreen({ name: "password", reason: outcome.reason });
        break;
      case "scan":
      case "notPdf":
      case "unsupported":
        setScreen({ name: "problem", kind: outcome.kind });
        break;
    }
  }

  async function onFile(file: File) {
    setFileName(file.name);
    const data = new Uint8Array(await file.arrayBuffer());
    bytes.current = data;
    await run(data);
  }

  async function onUnlock(password: string) {
    if (demo || bytes.current === null) return;
    await run(bytes.current, password);
  }

  const chooseAnother = () => backToStart();

  // About is an overlay: the screen behind it keeps its state, so returning
  // from it does not re-read a PDF or lose a loaded result.
  if (showAbout) {
    return <AboutScreen onBack={() => setShowAbout(false)} />;
  }

  switch (screen.name) {
    case "start":
      return <StartScreen onFile={onFile} onAbout={() => setShowAbout(true)} />;
    case "reading":
      return <ReadingScreen page={screen.page} total={screen.total} />;
    case "password":
      return (
        <PasswordScreen
          fileName={demo ? demoPasswordFileName : fileName}
          reason={screen.reason}
          onUnlock={onUnlock}
          onChooseDifferent={chooseAnother}
        />
      );
    case "problem":
      return <ProblemScreen kind={screen.kind} onChooseAnother={chooseAnother} />;
    case "result":
      return (
        <ResultScreen
          parsed={screen.parsed}
          index={screen.index}
          onSelect={(index) => setScreen({ ...screen, index })}
          onBack={backToStart}
          onAbout={() => setShowAbout(true)}
        />
      );
  }
}