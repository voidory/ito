import { isLabsEnabled } from "./labs";
import { useCallback, useEffect, useState } from "react";
import { ContextMenuSurface, type ContextMenuEntry } from "./ui/ContextMenu";
import { Icons } from "./ui/icons";
import type { RelationshipId } from "../model";
import type { Workbench } from "./workbench";
import {
  openNodePageAction,
  openRelationshipPageAction,
  openRelationshipWorkspaceAction,
} from "./nodeActions";

/**
 * App-wide right-click menu. The browser's default menu ("Back / Reload / View
 * source…") is never useful in this app, so outside editable text we replace it
 * with a short list that depends on WHAT was clicked:
 *
 *  - the PDF page keeps its own richer menu (it prevents default first, so this
 *    layer steps aside);
 *  - text inputs / the page editor keep the native menu (cut / copy / paste /
 *    spell-check), which a custom list cannot replicate;
 *  - everywhere else: view-specific actions, then "Go to…" navigation.
 *
 * Graph actions call the same underlying Workbench command functions as the
 * selected-node/hub controls. DOM-control simulation is intentionally avoided
 * for graph operations; legacy shell/library navigation continues to reuse the
 * existing visible controls.
 */

function press(testId: string): void {
  (document.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null)?.click();
}

function isEditable(el: Element | null): boolean {
  if (!el) return false;
  if (el.closest("input, textarea, select, [contenteditable='true'], .ProseMirror")) return true;
  return false;
}

interface MenuState {
  readonly x: number;
  readonly y: number;
  readonly entries: readonly ContextMenuEntry[];
  readonly label: string;
}

function navEntries(): ContextMenuEntry[] {
  return [
    { kind: "label", id: "h-go", label: "Go to" },
    { id: "go-files", label: "Files", icon: Icons.files, onSelect: () => press("view-files") },
    { id: "go-nodes", label: "Nodes", icon: Icons.nodes, onSelect: () => press("view-nodes") },
    { id: "go-history", label: "History", icon: Icons.history, onSelect: () => press("view-history") },
    // LIVE-4: the Captures view is a Labs feature.
    ...(isLabsEnabled()
      ? [{ id: "go-captures", label: "Captures", icon: Icons.inbox, onSelect: () => press("view-captures") }]
      : []),
  ];
}

/** Build the entries for a right-click on `target`. Exported for tests. */
export function buildContextEntries(
  target: Element,
  selectedText: string,
  wb?: Workbench,
  bump?: () => void,
): {
  entries: ContextMenuEntry[];
  label: string;
} {
  const entries: ContextMenuEntry[] = [];
  let label = "Actions";

  if (selectedText) {
    entries.push({
      id: "copy",
      label: "Copy",
      icon: Icons.copy,
      shortcut: "Ctrl C",
      onSelect: () => void navigator.clipboard?.writeText(selectedText),
    });
    entries.push({ kind: "separator", id: "s-copy" });
  }

  const libraryRow = target.closest('[data-testid="library-item"]');
  const node = target.closest('[data-testid="graph-node"]');
  const hub = target.closest('[data-testid="graph-hub"]');

  if (libraryRow) {
    label = "Document actions";
    const id = libraryRow.getAttribute("data-source-id");
    entries.push({
      id: "doc-open",
      label: "Open",
      icon: Icons.open,
      onSelect: () => (libraryRow.querySelector('[data-testid="library-open"]') as HTMLElement | null)?.click(),
    });
    entries.push({
      id: "doc-select",
      label: "Select for “Open together”",
      icon: Icons.plus,
      onSelect: () => (libraryRow.querySelector('input[type="checkbox"]') as HTMLElement | null)?.click(),
    });
    entries.push({ kind: "separator", id: "s-doc" });
    entries.push({
      id: "doc-delete",
      label: "Delete…",
      icon: Icons.trash,
      danger: true,
      onSelect: () =>
        (document.querySelector(`[data-testid="delete-source"][data-source-id="${id}"]`) as HTMLElement | null)?.click(),
    });
    entries.push({ kind: "separator", id: "s-doc2" });
  } else if (target.closest('[data-testid="library"]')) {
    label = "Library actions";
    entries.push({ id: "lib-import", label: "Import PDF…", icon: Icons.upload, onSelect: () => press("import-pdf-btn") });
    entries.push({ id: "lib-web", label: "Add website…", icon: Icons.globe, onSelect: () => press("add-website") });
    entries.push({ id: "lib-zotero", label: "Import from Zotero…", icon: Icons.files, onSelect: () => press("import-zotero-btn") });
    entries.push({ kind: "separator", id: "s-lib" });
  } else if (node) {
    label = "Node actions";
    const pageId = node.getAttribute("data-page-id");
    if (wb && bump && pageId) {
      entries.push({
        id: "node-open",
        label: "Open page",
        icon: Icons.open,
        onSelect: () => openNodePageAction(wb, pageId, bump),
      });
    }
    entries.push({ kind: "separator", id: "s-node" });
  } else if (hub) {
    label = "Connection actions";
    const relationshipId = hub.getAttribute("data-relationship-id");
    if (wb && bump && relationshipId) {
      entries.push({
        id: "hub-open",
        label: "Open connecting page",
        icon: Icons.open,
        onSelect: () => openRelationshipPageAction(wb, relationshipId, bump),
      });
      entries.push({
        id: "hub-workspace",
        label: "Open workspace",
        icon: Icons.open,
        onSelect: () => openRelationshipWorkspaceAction(wb, relationshipId, bump),
      });
      entries.push({
        id: "hub-label",
        label: "Edit label…",
        icon: Icons.pencil,
        onSelect: () => {
          const current =
            wb.conceptGraph().links.find((link) => link.relationshipId === relationshipId)?.label ?? "";
          const next = window.prompt("Connecting page label", current);
          if (next !== null) void wb.setRelationshipLabel(relationshipId as RelationshipId, next).then(bump);
        },
      });
    }
    entries.push({ kind: "separator", id: "s-hub" });
  } else if (target.closest('[data-testid="nodes-view"]')) {
    label = "Map actions";
    entries.push({ id: "map-subject", label: "New subject page", icon: Icons.plus, onSelect: () => press("nodes-create-subject-btn") });
    entries.push({ id: "map-category", label: "New category", icon: Icons.plus, onSelect: () => press("nodes-create-category-btn") });
    entries.push({ id: "map-connect", label: "Connect nodes", icon: Icons.link, onSelect: () => press("nodes-connect-mode-btn") });
    entries.push({ kind: "separator", id: "s-map" });
    entries.push({ id: "map-reset", label: "Reset view", icon: Icons.reset, onSelect: () => press("canvas-zoom-reset") });
    entries.push({ kind: "separator", id: "s-map2" });
  } else if (target.closest('[data-testid="reader"]')) {
    label = "Reader actions";
    entries.push({ id: "rd-back", label: "Back to Library", icon: Icons.files, onSelect: () => press("back-to-library") });
    entries.push({ id: "rd-annots", label: "Show / hide annotations", icon: Icons.panel, onSelect: () => press("toggle-highlights-tab") });
    entries.push({ id: "rd-thumbs", label: "Show / hide thumbnails", icon: Icons.panel, onSelect: () => press("toggle-left-sidebar") });
    entries.push({ id: "rd-fit", label: "Fit width", icon: Icons.fitWidth, onSelect: () => press("fit-width") });
    entries.push({ kind: "separator", id: "s-rd" });
  }

  entries.push(...navEntries());
  return { entries, label };
}

export function AppContextMenu({
  wb,
  bump,
}: {
  wb: Workbench;
  bump: () => void;
}): JSX.Element | null {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const close = useCallback(() => setMenu(null), []);

  useEffect(() => {
    const onContextMenu = (e: MouseEvent): void => {
      // A surface that already handled it (the PDF page menu) wins.
      if (e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      // Native menu stays for editable text (cut/copy/paste/spellcheck).
      if (isEditable(target)) return;
      // Our own menu: just suppress the browser's.
      if (target.closest(".ito-ctx-menu")) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      const sel = window.getSelection()?.toString().trim() ?? "";
      const { entries, label } = buildContextEntries(target, sel, wb, bump);
      setMenu({ x: e.clientX, y: e.clientY, entries, label });
    };
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  if (!menu) return null;
  return (
    <ContextMenuSurface
      x={menu.x}
      y={menu.y}
      entries={menu.entries}
      ariaLabel={menu.label}
      onClose={close}
    />
  );
}
