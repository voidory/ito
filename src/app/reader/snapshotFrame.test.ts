import { describe, expect, it } from "vitest";
import { buildSnapshotSrcdoc, neutralizeCss } from "./snapshotFrame";

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("buildSnapshotSrcdoc (LIVE-0, STAB-4): nothing in a snapshot can load a resource", () => {
  const hostile = [
    '<base href="http://127.0.0.1:9/">',
    "<p>Saved article</p>",
    '<img/onerror="window.__snapshotScript=1" src=x>',
    '<img src="http://evil.test/remote.png" srcset="http://evil.test/a.png 2x">',
    '<link rel="stylesheet" href="http://evil.test/s.css">',
    '<script src="http://evil.test/s.js"></script>',
    '<iframe src="http://evil.test/"></iframe>',
    '<video poster="http://evil.test/p.png"><source src="http://evil.test/v.mp4"></video>',
    '<div style="background:url(http://evil.test/bg.png)">bg</div>',
    "<style>@import url(http://evil.test/i.css); body{background:url('http://evil.test/b.png')}</style>",
    '<svg><image href="http://evil.test/i.svg"/><use xlink:href="http://evil.test/u.svg#x"/></svg>',
    '<a href="https://example.com/next" target="_self">next page</a>',
    '<a href="#top">top</a>',
    '<meta http-equiv="refresh" content="0;url=http://evil.test/">',
    '<img src="data:image/png;base64,iVBORw0KGgo=" alt="inline">',
  ].join("");

  const out = buildSnapshotSrcdoc(hostile);
  const doc = parse(out);

  it("keeps the readable text", () => {
    expect(doc.body.textContent).toContain("Saved article");
    expect(doc.body.textContent).toContain("next page");
  });

  it("puts the CSP meta first in the head", () => {
    const first = doc.head.firstElementChild;
    expect(first?.getAttribute("http-equiv")).toBe("Content-Security-Policy");
    expect(first?.getAttribute("content")).toContain("default-src 'none'");
  });

  it("leaves no element that loads or embeds anything", () => {
    expect(doc.querySelectorAll("script, iframe, link, base, object, embed, meta[http-equiv=refresh]")).toHaveLength(0);
  });

  it("leaves no external URL in any attribute, style or style block", () => {
    expect(out).not.toMatch(/evil\.test/);
    expect(out).not.toMatch(/127\.0\.0\.1/);
    expect(out).not.toMatch(/onerror/i);
  });

  it("makes links inert but keeps their address readable, and keeps in-page fragments", () => {
    const links = Array.from(doc.querySelectorAll("a"));
    const next = links.find((a) => a.textContent === "next page")!;
    expect(next.hasAttribute("href")).toBe(false);
    expect(next.hasAttribute("target")).toBe(false);
    expect(next.getAttribute("title")).toBe("https://example.com/next");
    const top = links.find((a) => a.textContent === "top")!;
    expect(top.getAttribute("href")).toBe("#top");
  });

  it("keeps inline data: images", () => {
    const img = doc.querySelector('img[alt="inline"]');
    expect(img?.getAttribute("src")).toMatch(/^data:image\/png/);
  });

  it("neutralizeCss removes url() and @import", () => {
    expect(neutralizeCss("@import 'x.css'; a{background:url(x.png) no-repeat}")).toBe(
      " a{background:none no-repeat}",
    );
  });
});
