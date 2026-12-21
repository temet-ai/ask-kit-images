export const meta = {
  purpose: "The newest image files in the folders captures land in (browser and chrome kit shots, this kit's copies, today's screens frames, the desk helper, ~/Pictures and its Screenshots), newest first. For 'the screenshot I just took'.",
  params: { minutes: "how far back, default 180", folder: "one more folder to look in", max: "most files, default 20" },
  returns: "{images:[{file, from, bytes, modified}], count, looked}",
  example: 'await scripts.run("recent", { minutes: 30 })',
};

export default async function ({ img }, p = {}) {
  return img.recent(p);
}
