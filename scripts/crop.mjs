export const meta = {
  purpose: "A full-resolution crop of named grid cells or a pixel box, enlarged up to 4x when small, with rulers that read the original's pixels. For small text, thin lines and edges that the scaled copy loses.",
  params: { file: "the image", cells: '"B2" or "B2:C3" (the grid of the same cols and rows as grid used)', box: '"x,y,w,h" in the original\'s pixels, or {x, y, width, height}', pad: "pixels added round the region", grid: "true to draw a finer grid on the crop", contrast: "true for faint digits or low-contrast text: grey, with the contrast stretched", cols: "the grid's columns, when grid used other than the default", rows: "the grid's rows" },
  returns: "{file, region, box, cells, path, enlarged}",
  example: 'await scripts.run("crop", { file: "/tmp/plan.png", cells: "F4:F5", pad: 20 })',
};

export default async function ({ img }, { file, ...o } = {}) {
  if (!o.cells && !o.box) throw new Error('crop needs cells ("B2:C3") or box ("x,y,w,h")');
  return img.crop(file, o);
}
