export const meta = {
  purpose: "Lightness (CIE L*, 0 black to 100 white) and sharpness (variance of the Laplacian, also against the whole picture) in named boxes or cells, or for every cell of the grid with the darkest, lightest and softest cell. For: is it dark, blank, washed out, blurred, and which part.",
  params: { file: "the image", cells: "one region by cells", box: "one region", regions: '["A1", "C2:D3", {box: "x,y,w,h"}] several regions', cols: "grid columns", rows: "grid rows" },
  returns: "{whole, regions? | cells, darkest, lightest, softest}",
  example: 'await scripts.run("measure", { file: "/tmp/layers.jpg", cols: 2, rows: 2 })',
};

export default async function ({ img }, { file, ...o } = {}) {
  return img.measure(file, o);
}
