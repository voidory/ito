/**
 * LIVE-0 (STAB-4, owner decision A4): build the `srcdoc` for a website
 * snapshot so the sandboxed frame can load nothing from the network.
 *
 * The empty `sandbox` attribute already stops scripts, forms, popups and
 * top-level navigation, and a meta CSP asks the browser to fetch nothing. CI's
 * Chromium still requested the snapshot's images before the meta CSP applied,
 * so the CSP cannot be the only barrier. This module removes every reference
 * that can load a resource BEFORE the HTML reaches the frame:
 *
 *  - elements that load or embed something: script, iframe, frame, frameset,
 *    object, embed, applet, link, base, portal, and meta refresh;
 *  - resource attributes (src, srcset, poster, background, data, action,
 *    formaction, ping, imagesrcset, lowsrc, dynsrc), except `data:` image URLs;
 *  - `href`/`xlink:href` on anything but an in-document `#fragment`, including
 *    links: a link becomes inert text that keeps its address in `title`;
 *  - `url(...)` and `@import` in style attributes and `<style>` blocks;
 *  - inline event handlers (`on*`), whatever their spelling.
 *
 * Pure apart from `DOMParser` (available in browsers and jsdom).
 */

const CSP =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

const DROP_ELEMENTS =
  "script, iframe, frame, frameset, object, embed, applet, link, base, portal, noscript, meta[http-equiv]";

const RESOURCE_ATTRS = [
  "src",
  "srcset",
  "poster",
  "background",
  "data",
  "action",
  "formaction",
  "ping",
  "imagesrcset",
  "lowsrc",
  "dynsrc",
  "longdesc",
  "codebase",
  "archive",
  "manifest",
];

const DATA_IMAGE = /^\s*data:image\//i;

/** Replace every url(...) and drop every @import in a CSS string. */
export function neutralizeCss(css: string): string {
  return css
    .replace(/@import[^;]*;?/gi, "")
    .replace(/url\s*\(\s*(['"]?)[^)]*?\1\s*\)/gi, "none")
    .replace(/image-set\s*\([^)]*\)/gi, "none");
}

/**
 * Return the snapshot as a full HTML document that references no external
 * resource, with the CSP meta as the first element of its head.
 */
export function buildSnapshotSrcdoc(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");

  doc.querySelectorAll(DROP_ELEMENTS).forEach((el) => el.remove());

  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
      } else if (RESOURCE_ATTRS.includes(name)) {
        const keep = (name === "src" || name === "srcset") && DATA_IMAGE.test(value) && !value.includes(",http");
        if (!keep) el.removeAttribute(attr.name);
      } else if (name === "href" || name === "xlink:href") {
        if (!value.trim().startsWith("#")) {
          const isLink = el.localName === "a" || el.localName === "area";
          el.removeAttribute(attr.name);
          if (isLink && value.trim() && !el.hasAttribute("title")) {
            el.setAttribute("title", value.trim());
          }
        }
      } else if (name === "style") {
        el.setAttribute("style", neutralizeCss(value));
      } else if (name === "target") {
        el.removeAttribute(attr.name);
      }
    }
  });

  doc.querySelectorAll("style").forEach((style) => {
    style.textContent = neutralizeCss(style.textContent ?? "");
  });

  const meta = doc.createElement("meta");
  meta.setAttribute("http-equiv", "Content-Security-Policy");
  meta.setAttribute("content", CSP);
  doc.head.prepend(meta);

  return "<!doctype html>" + doc.documentElement.outerHTML;
}
