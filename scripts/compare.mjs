export const meta = {
  purpose: "PASS or FAIL per visible feature between a reference (a drawing, photo, frame of video, or design) and a candidate (a render, screenshot or new version), ending in VERDICT PASS or VERDICT FAIL. It refuses a reference that is itself a render. Give it only the two paths and, if useful, one line naming the part; never the maker's numbers or claims.",
  params: { reference: "the real thing: drawing, photo, frame or design", candidate: "what is checked against it", question: "optional: one line naming the part to compare" },
  returns: "{answer, kind, model, files, seconds, costUsd}",
  example: 'await scripts.run("compare", { reference: "/tmp/ground-floor.png", candidate: "/tmp/render.png" })',
};

export default async function ({ img }, { reference, candidate, question } = {}) {
  if (!reference || !candidate) throw new Error("compare needs reference and candidate");
  return img.look([reference, candidate], { question, kind: "compare" });
}
