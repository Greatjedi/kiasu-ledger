/** The round chop: a STEADY double ring with a tick, or a dashed CHECK AGAIN. */
export function Stamp({ chop }: { chop: "STEADY" | "CHECK AGAIN" }) {
  if (chop === "STEADY") {
    return (
      <svg class="chop chop-steady" width="104" height="104" viewBox="0 0 104 104" role="img" aria-label="STEADY stamp">
        <circle cx="52" cy="52" r="48" fill="none" stroke="currentColor" stroke-width="3" />
        <circle cx="52" cy="52" r="40" fill="none" stroke="currentColor" stroke-width="1.5" />
        <text x="52" y="47" text-anchor="middle" class="chop-word" font-size="15" textLength="60" lengthAdjust="spacingAndGlyphs">STEADY</text>
        <path d="M36 60 l10 9 l22 -20" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    );
  }
  return (
    <svg class="chop chop-check" width="104" height="104" viewBox="0 0 104 104" role="img" aria-label="CHECK AGAIN stamp">
      <circle cx="52" cy="52" r="48" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="10 5" />
      <text x="52" y="46" text-anchor="middle" class="chop-word" font-size="14" textLength="54" lengthAdjust="spacingAndGlyphs">CHECK</text>
      <text x="52" y="66" text-anchor="middle" class="chop-word" font-size="14" textLength="56" lengthAdjust="spacingAndGlyphs">AGAIN</text>
    </svg>
  );
}