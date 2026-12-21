export const meta = {
  purpose: "Colours measured, not guessed: the hex colour at points, the commonest colours of a region with the contrast ratio of the top two, where a colour appears (pixels, box, cells, separate patches), and the WCAG contrast ratio of two colours.",
  params: { file: "the image", at: '"x,y;x,y" points to sample (two points also give their contrast)', cells: "a region by cells", box: '"x,y,w,h" a region', find: '"#ff0000": where this colour appears', tolerance: "how far a pixel may be from find's colour, 0-441, default 60", pair: '"#777777,#ffffff": the contrast of two colours (no file needed)' },
  returns: "{samples?, region?:{colours:[{hex, share}], contrastOfTopTwo}, find?:{pixels, box, centre, cells, groups}, contrast?:{ratio, ...}}",
  example: 'await scripts.run("colour", { file: "/tmp/plan-check.png", find: "#ff0000", tolerance: 80 })',
};

export default async function ({ img }, { file, ...o } = {}) {
  return img.colour(file, o);
}
