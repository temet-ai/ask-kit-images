export const meta = {
  purpose: "A contact sheet: many frames or screenshots folded into one image, each tile labelled with its number and file name, so one look covers them all. Takes files or a folder (up to 48 images, sorted by name).",
  params: { files: "paths, or a folder", cols: "tiles across, default about square", max: "most images, default 48" },
  returns: "{path, count, cols, tiles:[{n, file}]}",
  example: 'await scripts.run("sheet", { files: "~/Pictures/screens/2026-12-21" })',
};

export default async function ({ img }, { files, folder, ...o } = {}) {
  return img.sheet(files ?? folder, o);
}
