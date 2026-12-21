export const meta = {
  purpose: "A review of a page or app screen from its screenshots (usually phone and desktop widths): findings graded block, fix or note, with where each is. With url it takes the screenshots first through the browser kit at 390 and 1440 px. Measure with the browser kit's layout too: this reports what is seen.",
  params: { files: "screenshots to review", url: "a page to shoot first instead", widths: "for url, default [390, 1440]", fullPage: "for url, true for the whole page", question: "optional: what the screen is for, or what to look at" },
  returns: "{answer, kind, model, files, seconds, costUsd, shots?}",
  example: 'await scripts.run("review", { url: "http://127.0.0.1:3000/" })',
};

export default async function ({ img }, { files, url, widths, fullPage, question } = {}) {
  let shots;
  if (!files && url) {
    shots = await img.capture({ url, widths, fullPage });
    files = shots.files;
  }
  if (!files) throw new Error("review needs files or url");
  const r = await img.look(files, { question, kind: "review" });
  return shots ? { ...r, shots: shots.shots } : r;
}
