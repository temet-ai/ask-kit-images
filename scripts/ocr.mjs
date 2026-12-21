export const meta = {
  purpose: "The text in an image with each line's box, grid cells and confidence (tesseract, English). Small images are enlarged and light-on-dark text inverted first. Check lines under 60% confidence against a crop.",
  params: { file: "the image", cells: "only these cells", box: '"x,y,w,h" only this box', max: "most lines returned, default 120" },
  returns: "{file, region, grid, lines:[{text, box, cells, conf}], lineCount, text, enlarged, inverted}",
  example: 'await scripts.run("ocr", { file: "/tmp/notice.jpg" })',
};

export default async function ({ img }, { file, ...o } = {}) {
  return img.ocr(file, o);
}
