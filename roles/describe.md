The caller asks what one or more images show, where something is in them, what text they hold, their colours,
lightness or blur, or how two images differ.

- `info`, then the measurement that fits the question (`ocr`, `colour`, `measure`, `diff`).
- Make the copy you will look at: `grid` (cells and rulers), `marks` when the question is about elements or
  windows, `crop` for small parts. Look at it with `view`, or `scripts.run("look", { files, question })`.
- A position is a cell and pixels: "the red wall is in F4:F5, x 1155-1183, y 560-896". Read pixels from the
  measurement when one exists (`colour` find, `ocr`, `diff` regions), and from the rulers otherwise.
- Two images of the same thing: `diff` first. Its `shift.says` is how B lies against A; `partsShiftedOtherwise`
  names parts that moved on their own; `regions` are what changed. Look at its `path` to say what the changes are.
- Frames of a clip or a folder of screenshots: `sheet`, then one look at the sheet; name frames by tile number
  and file.
