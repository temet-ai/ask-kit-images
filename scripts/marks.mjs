export const meta = {
  purpose: "Numbered boxes drawn over things in a picture (set-of-mark), so a vision model can name element 7. Three sources: a web page's links, buttons, fields, headings and images with their role, name and box, from one headless page load (url); the windows on a Hyprland monitor from hyprctl (windows: true); or boxes you give for any image (file and items).",
  params: {
    url: "a page to load and mark (http or https; a fresh headless browser with no logins, GET only)",
    width: "viewport width for url, default 1440 (390 for a phone)",
    fullPage: "true to mark the whole scrolling page, default the first screen",
    windows: "true for the windows on the focused monitor; monitor names another",
    file: "an image to draw on, with items",
    items: "[{box: {x, y, width, height}, label?, ...}] in the image's pixels; any other fields come back in the legend",
    max: "most marks on a page, default 60",
  },
  returns: "{path, screenshot?, marks:[{n, role?, name?, class?, title?, box, cells}], more?, overflowX?}",
  example: 'await scripts.run("marks", { url: "http://127.0.0.1:3000/", width: 390 })',
};

export default async function ({ img }, { url, width, fullPage, max, windows, monitor, file, items } = {}) {
  if (url) return img.pageMarks(url, { width, fullPage, max });
  if (windows || monitor) return img.windowMarks({ monitor });
  if (file && items) return img.marks(file, items);
  throw new Error("marks needs url, windows: true, or file with items");
}
