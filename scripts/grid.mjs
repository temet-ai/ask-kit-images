export const meta = {
  purpose: "An annotated copy of an image with a labelled grid (cells A1, B2: column letter, row number) and pixel rulers in the original's pixels along the top and left edge, scaled to what a vision model sees (1568 px at most; a small image is enlarged up to 4x). An image shown under 60% also comes with closeUps, up to 6 pieces that cover it at a larger size. Look at this copy rather than the original, so an answer can name a cell or a pixel.",
  params: { file: "the image", cols: "columns, default so cells are about square (5 across the short side)", rows: "rows, as cols" },
  returns: "{file, width, height, path, cols, rows, cells, shownScale}",
  example: 'await scripts.run("grid", { file: "/tmp/plan.png" })',
};

export default async function ({ img }, { file, ...o } = {}) {
  return img.grid(file, o);
}
