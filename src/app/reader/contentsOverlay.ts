import type { ResolvedContentsLink } from "../../pdf/contents";

/**
 * TOC-4: clickable links drawn ON the contents page, one over each contents
 * line (detected or set by hand). Painted straight into each page stage, like
 * the highlight overlays, in percentages of the page so zoom needs no redraw.
 * The tooltip carries the reason (TOC-1), so a link that was corrected or could
 * not be checked says so where it is clicked.
 */

export const CONTENTS_LINK_CLASS = "ito-contents-link";

interface StageHolder {
  readonly stage: HTMLElement;
}

export function drawContentsLinks(
  pages: readonly StageHolder[],
  links: readonly ResolvedContentsLink[] | null,
  onJump: (pageNumber: number) => void,
): void {
  for (const p of pages) {
    p.stage.querySelectorAll(`.${CONTENTS_LINK_CLASS}`).forEach((el) => el.remove());
  }
  if (!links || links.length === 0) return;
  const byIndex = new Map<string, HTMLElement>();
  for (const p of pages) {
    const idx = p.stage.dataset.pageIndex;
    if (idx != null) byIndex.set(idx, p.stage);
  }
  for (const link of links) {
    const stage = byIndex.get(String(link.onPage - 1));
    if (!stage || !link.rect) continue;
    const el = stage.ownerDocument.createElement("a");
    el.className = CONTENTS_LINK_CLASS;
    el.dataset.testid = "contents-page-link";
    el.setAttribute("data-testid", "contents-page-link");
    el.dataset.title = link.title;
    el.dataset.status = link.status;
    el.dataset.target = link.target == null ? "" : String(link.target);
    el.title = link.reason;
    el.setAttribute("role", "link");
    el.tabIndex = 0;
    el.setAttribute(
      "aria-label",
      link.target == null ? `${link.title}: no target page` : `${link.title}: go to page ${link.target}`,
    );
    if (link.target == null) el.setAttribute("aria-disabled", "true");
    const pad = 0.004;
    Object.assign(el.style, {
      left: `${Math.max(0, link.rect.x - pad) * 100}%`,
      top: `${Math.max(0, link.rect.y - pad) * 100}%`,
      width: `${(link.rect.width + 2 * pad) * 100}%`,
      height: `${(link.rect.height + 2 * pad) * 100}%`,
    });
    const go = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      if (link.target != null) onJump(link.target);
    };
    // Keep the reader's selection and tool handlers out of a link click.
    el.addEventListener("mousedown", (e) => e.stopPropagation());
    el.addEventListener("mouseup", (e) => e.stopPropagation());
    el.addEventListener("click", go);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") go(e);
    });
    stage.appendChild(el);
  }
}
