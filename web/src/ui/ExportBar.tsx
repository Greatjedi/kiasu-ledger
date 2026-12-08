import { useState } from "preact/hooks";
import type { OfxAccountType } from "../../../packages/ledger-core/src/index";
import { exportFile, type ExportKind } from "../logic/exportFile";
import type { ParsedStatement } from "../../../packages/bank-parsers/src/index";

const OFX_TYPES: ReadonlyArray<{ value: OfxAccountType; label: string }> = [
  { value: "SAVINGS", label: "Savings" },
  { value: "CHECKING", label: "Checking" },
  { value: "CREDITCARD", label: "Credit card" },
];

/** Build the file, hand it to a temporary <a download> and release the URL. */
function download(kind: ExportKind, p: ParsedStatement, ofxType: OfxAccountType) {
  const file = exportFile(kind, p, ofxType);
  const blob = new Blob([file.text], { type: file.mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke a moment later: revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The dark export pill. On phones it floats at the bottom and hides
 * "Actual Budget", "OFX" and the account type behind a More button.
 */
export function ExportBar({
  p,
  tone,
  ofxType,
  onOfxType,
}: {
  p: ParsedStatement;
  tone: "steady" | "check";
  ofxType: OfxAccountType;
  onOfxType: (t: OfxAccountType) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div class={open ? "export-region export-open" : "export-region"}>
      <div class="export-extra">
        <button type="button" class="btn btn-extra" onClick={() => download("actual", p, ofxType)}>
          Actual Budget
        </button>
        <button type="button" class="btn btn-extra" onClick={() => download("ofx", p, ofxType)}>
          OFX
        </button>
        <div class="ofx-type">
          <label class="ofx-type-label" for="ofx-account-type">OFX account type</label>
          <select
            id="ofx-account-type"
            class="ofx-select"
            value={ofxType}
            onChange={(e) => onOfxType(e.currentTarget.value as OfxAccountType)}
          >
            {OFX_TYPES.map((t) => (
              <option value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div class="export-bar">
        <span class="export-label">{tone === "check" ? "Export anyway" : "Take it away"}</span>
        <button type="button" class="btn btn-kaya" onClick={() => download("csv", p, ofxType)}>
          CSV
        </button>
        <button
          type="button"
          class="btn btn-bar-outline export-more"
          aria-expanded={open ? "true" : "false"}
          onClick={() => setOpen(!open)}
        >
          More
        </button>
      </div>
    </div>
  );
}