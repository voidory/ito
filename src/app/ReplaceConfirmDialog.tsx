import { useEffect } from "react";
import type { FuzzyMatchPrompt } from "./workbench";

/** The match reason in plain words. */
function why(prompt: FuzzyMatchPrompt): string {
  return prompt.tier === "revised-draft"
    ? "it has the same file name apart from a draft or version mark"
    : "much of its text is the same";
}

/**
 * LIVE-5 (owner decision B3): asked when an imported PDF only fuzzily matches a
 * paper already in the Library. Replace swaps in the new file and keeps the
 * existing highlights and notes; Keep both imports it as a separate paper.
 * Escape means Keep both (the safe choice).
 */
export function ReplaceConfirmDialog({
  prompt,
  onAnswer,
}: {
  prompt: FuzzyMatchPrompt;
  onAnswer: (answer: "replace" | "keep-both") => void;
}): JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onAnswer("keep-both");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAnswer]);

  return (
    <div className="ito-modal-backdrop">
      <div
        data-testid="replace-confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="replace-confirm-title"
        className="ito-replace-confirm"
      >
        <h3 id="replace-confirm-title">Is this a new version of a paper you have?</h3>
        <p>
          <b>{prompt.incomingTitle}</b> looks like a new version of{" "}
          <b data-testid="replace-confirm-existing">{prompt.existingTitle}</b>, because {why(prompt)}.
        </p>
        <p className="ito-replace-confirm-note">
          Replace swaps in the new file and keeps your highlights and notes on it; the old
          PDF file is not kept. Keep both adds it as a separate paper.
        </p>
        <div className="ito-replace-confirm-actions">
          <button data-testid="replace-confirm-keep-both" onClick={() => onAnswer("keep-both")} autoFocus>
            Keep both
          </button>
          <button data-testid="replace-confirm-replace" onClick={() => onAnswer("replace")}>
            Replace
          </button>
        </div>
      </div>
    </div>
  );
}
