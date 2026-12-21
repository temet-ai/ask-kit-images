export const meta = {
  purpose: "A vision model looks at image files and answers a question in text. Give it the annotated copy (from grid, marks or crop) rather than the original, so the answer names cells, marks and pixels. Runs on the kit's describe model through the claude CLI; the answer, model, seconds and cost come back.",
  params: { files: "a path or up to 8 paths (fold more into one with sheet)", question: "what to answer, in the caller's words plus what to look for" },
  returns: "{answer, kind, model, files, seconds, costUsd}",
  example: 'await scripts.run("look", { files: [g.path], question: "Which cell holds the red wall, and does it run along or across the page?" })',
};

export default async function ({ img }, { files, file, question } = {}) {
  return img.look(files ?? file, { question, kind: "describe" });
}
