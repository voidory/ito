import type { SourceId } from "../../model";
import type { ContentsLinkStatus, ResolvedContentsLink } from "../../pdf/contents";
import type { Workbench } from "../workbench";

/**
 * TOC-3: the Contents tab of the left reader sidebar. Lists the paper's
 * contents entries as ito checked them (TOC-1): where each one goes, and why.
 * "Link to page N" points an entry at the page being read (stored on the Source,
 * TOC-2); "Undo my link" hands it back to detection.
 */

const STATUS_LABEL: Record<ContentsLinkStatus, string> = {
  verified: "Checked",
  corrected: "Corrected",
  unverified: "Not checked",
  broken: "No target",
  manual: "Set by you",
};

const STATUS_MARK: Record<ContentsLinkStatus, string> = {
  verified: "✓",
  corrected: "↪",
  unverified: "?",
  broken: "!",
  manual: "✎",
};

export function ContentsList({
  wb,
  sourceId,
  links,
  currentPage,
  onJump,
}: {
  wb: Workbench;
  sourceId: SourceId;
  links: readonly ResolvedContentsLink[] | null;
  currentPage: number;
  onJump: (pageNumber: number) => void;
}): JSX.Element {
  if (links == null) {
    return (
      <p data-testid="contents-loading" className="ito-contents-note">
        Reading the contents…
      </p>
    );
  }
  if (links.length === 0) {
    return (
      <p data-testid="contents-empty" className="ito-contents-note">
        No contents page found in this PDF. To add a link yourself, select a line of text,
        then choose <b>Link to page…</b>.
      </p>
    );
  }
  return (
    <ul data-testid="contents-list" className="ito-contents-list">
      {links.map((link) => (
        <li
          key={link.key}
          data-testid="contents-entry"
          data-status={link.status}
          data-target={link.target ?? ""}
          className="ito-contents-entry"
        >
          <button
            type="button"
            data-testid="contents-entry-go"
            className="ito-contents-go"
            disabled={link.target == null}
            onClick={() => link.target != null && onJump(link.target)}
            title={link.reason}
          >
            <span className="ito-contents-title">{link.title}</span>
            <span className="ito-contents-page">
              {link.target != null ? `p. ${link.target}` : "—"}
            </span>
          </button>
          <div className="ito-contents-meta">
            <span
              className="ito-contents-status"
              data-status={link.status}
              aria-label={STATUS_LABEL[link.status]}
            >
              {STATUS_MARK[link.status]} {STATUS_LABEL[link.status]}
            </span>
            {link.printed != null && <span> · printed {link.printed}</span>}
          </div>
          <p data-testid="contents-entry-reason" className="ito-contents-reason">
            {link.reason}
          </p>
          <div className="ito-contents-actions">
            {link.target !== currentPage && (
              <button
                type="button"
                data-testid="contents-entry-link-here"
                onClick={() =>
                  void wb.setContentsLink(sourceId, {
                    title: link.title,
                    onPage: link.onPage,
                    ...(link.printed != null ? { printedPage: link.printed } : {}),
                    targetPage: currentPage,
                    ...(link.rect ? { rect: link.rect } : {}),
                  })
                }
              >
                Link to page {currentPage}
              </button>
            )}
            {link.manual && (
              <button
                type="button"
                data-testid="contents-entry-reset"
                onClick={() => void wb.removeContentsLink(sourceId, link.onPage, link.title)}
              >
                Undo my link
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
