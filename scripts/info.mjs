export const meta = {
  purpose: "Size, format, mean lightness, the grid it gets, and how many tokens the image would cost if a model read it, for one or more image files. Cheap: run it first.",
  params: { files: "a path or a list of paths" },
  returns: "{images:[{file, format, mode, width, height, bytes, lightness, grid, tokensIfRead}]}",
  example: 'await scripts.run("info", { files: ["~/Pictures/screens/2026-12-21/herdr.png"] })',
};

export default async function ({ img }, { files, file } = {}) {
  return img.info(files ?? file);
}
