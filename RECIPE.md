# Recipe: images kit

## What it answers

What an image file shows, in text, so the calling agent never loads the pixels: what is in a screenshot,
render, photo, drawing, chart or folder of frames; where something is (grid cell, numbered mark, pixels);
the text in it with each line's place; colours, where a colour appears and contrast ratios; how dark, light
or blurred a part is; whether two images line up and what changed; PASS or FAIL per feature between a
reference and a candidate; and a review of a page or app screen at phone and desktop widths.

## What it needs

- Python 3 with numpy and Pillow in the kit's own `.venv`, made by `build.sh` (uv when it is there, else
  `python3 -m venv` and pip). ask-kit runs it at install as the `[[build]]` step; after `ask-kit kit link`
  run it once by hand.
- tesseract with English data, for OCR.
- The claude CLI, signed in, for `look`, `compare` and `review` (the vision step). A host whose REPL has
  `view(path)` and a backend that reads images can look without it.
- Optional: a Node `playwright` package and a Chromium for numbered marks over a page (`PLAYWRIGHT_MODULE`,
  detected as the browser kit does); `hyprctl` and `grim` for marks over desktop windows; the browser,
  chrome and screens kits for fresh captures.

## What it reads and runs

- Reads the image files a question names, relative to the caller's folder (`IMAGES_CWD`, detected with
  `pwd`), or the newest files in the folders captures land in (`recent`).
- Runs `py/imgtool.py` in `.venv` for every measurement and drawing. It writes annotated copies, crops,
  marks, diff pictures and contact sheets to `$ASK_KIT_STATE/images/<date>/`, and removes day folders older
  than 14 days.
- Runs `claude -p` with only the Read tool, no MCP servers and no user settings, with `--add-dir` for the
  folders of the files it looks at. The images go to the model on the person's own Claude account and
  nowhere else.
- Runs `ask-kit run browser shot`, `ask-kit run chrome page` and `ask-kit run screens shot` for fresh
  captures, and `grim -o` with `hyprctl -j monitors` and `clients` for the desktop.
- Page marks launch a headless Chromium with a fresh context, send only GET and HEAD requests, open only
  http and https, and refuse URLs with credentials and link-local addresses.
- `img.save` copies a file the kit made to a path the caller names. It is the one act, and refuses an
  existing file.

## Rebuild it from an empty folder

`ask-kit.toml` with one `module` source named `img` (`images.mjs`, `api.d.ts`), settings `IMAGES_CWD`
(detect `pwd`), `CLAUDE_BIN`, `PLAYWRIGHT_MODULE`, `BROWSER_EXECUTABLE`, `TASTE_FILE`, a `[[build]]` of
`sh build.sh`, and three roles (describe, compare, screen-review).

`py/imgtool.py` takes a command and a JSON object and prints JSON. Every position is in source pixels; a
grid cell is a column letter and a row number, the short side cut in 5 and the long side into cells about
as square, at most 16. Commands:

- `grid`: the picture scaled to 1568 px at most (what a vision model sees) in a frame with pixel rulers in
  source pixels, column letters and row numbers in the margins, grid lines and small cell names.
- `crop`: cells or a box at full resolution, enlarged 2x or 4x while its long side stays within 1000 px,
  with rulers that read source pixels.
- `marks`: numbered boxes from a list, each number outside its box where there is room, an arrow on an edge
  a box runs past, rulers round it.
- `ocr`: tesseract TSV in page-layout mode (psm 3), plus words from sparse-text mode (psm 11) that page
  layout skipped, at 60% confidence or more; the picture enlarged 2x or 3x when small and inverted when
  dark; lines with boxes, cells and confidence.
- `colour`: median of 3x3 at points; the commonest colours of a region (median cut to 16, shades within 30
  levels merged); where a colour appears with its box, cells and separate patches; WCAG contrast.
- `measure`: CIE L* and the variance of the Laplacian per region or cell, against the whole picture.
- `diff`: edges (gradient magnitude less a JPEG noise floor of 6), phase correlation over the whole picture
  and over 8x6 parts; a part counts as moved on its own only when its peak is clear (8 standard deviations)
  and the whole picture's shift fits it under 0.6 of its own peak, so straight lines and repeats are not
  counted; after undoing the shift, pixels more than 40 levels apart are grouped into numbered regions.
  Started from `tools/pictures/align.py` in github.com/dawiddutoit/floorplan.
- `sheet`: tiles labelled with number and file name.
- `info`: size, format, lightness and the tokens a model would spend reading it whole.

`images.mjs` exports `make({ settings, push, cwd, act })` returning `img` with those calls plus `look`
(three prompts: describe, compare, review; the model for each in `LOOK`), `pageMarks`, `windowMarks`,
`capture`, `recent`, `save` and `kit`. Scripts in `scripts/` wrap each with `meta`. The compare prompt is
floorplan's `agents/picture-comparer.md`: check the reference is real and refuse a render, read both whole,
list the features both show and compare each one (presence, count, position against its neighbours, size against its
neighbours, which way round), one PASS or FAIL line each, then a verdict. The review prompt holds the faults Dawid's frontend-review skill lists that only a
look can catch.

## Bench

`bench/questions.json`: thirteen questions and two script runs on the pictures in `bench/images`, made by
`bench/make.sh` (see its `about` for each known answer). `bench/looks.mjs` runs the eighteen look questions
on each candidate vision model, once, and is what picked the models in `LOOK`. The lodgings and
rates review questions count a fault as found only when the answer lists it as `block` or `fix`. `test/images.test.mjs`
checks the measurements with no model.
