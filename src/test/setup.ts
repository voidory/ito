// Vitest setup: fill jsdom gaps that real browsers have.
// LIVE-2: jsdom has no URL.createObjectURL, which the backup download uses.
if (typeof URL.createObjectURL !== "function") {
  Object.assign(URL, {
    createObjectURL: () => "blob:jsdom",
    revokeObjectURL: () => undefined,
  });
}
// jsdom does not implement navigation, so a download link's click would log
// "Not implemented: navigation". The download itself is a browser concern.
if (typeof HTMLAnchorElement !== "undefined") {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (this.hasAttribute("download")) return;
    click.call(this);
  };
}
