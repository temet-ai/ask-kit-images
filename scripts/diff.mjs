export const meta = {
  purpose: "Whether two images line up and what changed: the shift of B against A from edges by phase correlation (whole picture and 8x6 parts, so a part that moved on its own shows), then the regions that still differ once that shift is undone, numbered on a picture. B of another size is scaled to A first.",
  params: { a: "the first image (the reference or the earlier one)", b: "the second image", threshold: "how far a pixel must differ (0-255) to count as changed, default 40" },
  returns: "{shift:{dx, dy, sure, says}, aligned, partsShiftedOtherwise, changedShare, regions:[{n, box, cells, pixels}], path}",
  example: 'await scripts.run("diff", { a: "/tmp/before.png", b: "/tmp/after.png" })',
};

export default async function ({ img }, { a, b, ...o } = {}) {
  if (!a || !b) throw new Error("diff needs a and b");
  return img.diff(a, b, o);
}
