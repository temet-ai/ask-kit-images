export const meta = {
  purpose: "A fresh capture from the kit that makes it, for a question about how something looks now: a page in a fresh headless browser at phone and desktop widths (browser kit), a page in the person's own signed-in Chrome (chrome kit, signedIn: true), a window, region or layer as it is (screens kit), or a whole monitor (grim). Returns file paths to measure and look at.",
  params: { url: "a page", widths: "for url, default [390, 1440]", fullPage: "for url, the whole page", signedIn: "true to use the person's own Chrome for a page that needs their login", window: "a window's address, class or title (screens kit)", region: '"x,y WxH" (screens kit)', layer: "a layer-shell namespace (screens kit)", monitor: "a monitor name, or true for the focused one" },
  returns: "{from, files, ...}",
  example: 'await scripts.run("capture", { url: "http://127.0.0.1:3000/", widths: [390] })',
};

export default async function ({ img }, p = {}) {
  return img.capture({ ...p, desktop: p.monitor === true || undefined, monitor: p.monitor === true ? undefined : p.monitor });
}
