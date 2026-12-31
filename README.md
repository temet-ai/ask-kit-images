# ask-kit-images

An [ask-kit](https://github.com/temet-ai/ask-kit) kit that answers questions about image files in text, so
the agent that asks never loads the pixels. Give `ask` a screenshot, a render, a photo, a drawing, a folder
of frames or two images to compare, and a question. A vision model looks at annotated copies of the images
beside the kit's measurements (Claude Haiku to describe and compare, Claude Opus at low effort to review), and
the answer comes back with grid cells, mark numbers, pixels and the paths of the copies it looked at.

Questions from its bench, each with a known answer:

<!-- slop-lint-ignore P-TEASER -- these are questions put to the kit, quoted -->

- Which part of `plan-check.jpg` is drawn red? Give the grid cells and the pixel range.
- Do `drawing.jpg` and `drawing-shifted.jpg` line up? If not, by how much and which way?
- Check `drawing-edited.jpg` against the reference `drawing.jpg`, PASS or FAIL per feature.
- `library-390.png` is a phone screenshot. Does anything run past the right edge of the screen?
- Read the notice in `watch-rota.jpg`: who is on the Wednesday shift, and when does it start?

## Why

An image read into a Claude Code session stays in its context and is sent again with every later request,
until the session ends or is compacted. From 1 to 21 December 2026, Dawid's Opus and Fable main sessions
read 3,119 images:

| Source | Images |
|---|---|
| Read of PNG, JPEG or WebP files | 2,970 |
| `look.mjs` and Playwright screenshots | 93 |
| Claude in Chrome screenshots, and reads from screens or desktop folders | 28 |
| Renders | 28 |
| Blender MCP screenshots | 0 |

The first row includes 384 desktop screenshots read from `/run/user/1000/desk`, where a screenshot tool
saves them. In all, the images came to 4.4 M tokens written to the cache and 212 M tokens read back from
it: $77.94 at the prices mike records ($8 per million to write the cache, $0.20 per million to read it), or
$0.025 for each image read. An image was 1,424 tokens on average and was carried by 50.5 later requests on
average. Eleven sessions were compacted at least once while holding 20 or more
images; one held 202 images when it was compacted.

The numbers come from mike, which records every request of every Claude Code session. They count tool
calls in main sessions on Opus or Fable models. The token size
of each image is read from its header (1,525 images) or set to the average (1,594 images), and an image
counts as carried until the session's message count drops (a compaction).

## Install

You need [ask-kit](https://github.com/temet-ai/ask-kit#set-it-up), Python 3, tesseract with English data,
and the claude CLI signed in (the kit sends images to the vision model through it). Install builds the
kit's own Python environment with numpy and Pillow (`build.sh`, using uv when it is there).

Paste this into your agent:

```
Read ~/.config/ask-kit/AGENTS.md, then add this kit: github.com/temet-ai/ask-kit-images
```

Or run it yourself:

```sh
ask-kit kit install temet-ai/ask-kit-images        # shows what it reaches, changes and runs
ask-kit kit install temet-ai/ask-kit-images --yes  # installs it and runs build.sh
```

Restart your agents so `ask` lists `images`. Optional: a Node `playwright` package for numbered marks over
a page's elements, Hyprland's `hyprctl` and `grim` for marks over desktop windows, and the browser, chrome
and screens kits for fresh captures.

It is built on Linux. On macOS (arm64, 22 December 2026) the build and the offline test passed; marks over
desktop windows need Hyprland, so they are Linux only, and the list of recent images includes the folder
macOS saves screenshots to.

## What it carries

Scripts return numbers and file paths. The investigator, or the kit's vision model, looks at the annotated
copies.

| Script | What it gives |
|---|---|
| `info` | size, format, lightness, the grid it gets, and what reading it whole would cost in tokens |
| `grid` | a copy with a labelled grid (A1, B2) and pixel rulers in the original's pixels, at the size a vision model sees (small images are enlarged; a large one also comes as up to 6 close-ups) |
| `crop` | full-resolution crops of cells or a box, enlarged when small, with rulers in the original's pixels, and stretched contrast for faint digits |
| `marks` | numbered boxes (set-of-mark) over a page's links, buttons, fields, headings and images from one page load, over the windows on a Hyprland monitor, or over boxes you give |
| `ocr` | the text with each line's box, cells and confidence (tesseract) |
| `colour` | colours at points, the commonest colours of a region, where a colour appears, and WCAG contrast ratios |
| `measure` | lightness and sharpness in boxes or every cell, with the darkest, lightest and softest |
| `diff` | how far one image is shifted against another (phase correlation of edges, whole picture and 8x6 parts) and the regions that still differ |
| `sheet` | many frames folded into one labelled contact sheet |
| `look` | a vision model answers a question about the files |
| `compare` | PASS or FAIL per feature between a reference and a candidate; refuses a reference that is itself a render |
| `review` | findings on a page or screen at phone and desktop widths, graded block, fix or note |
| `capture` | a fresh capture through the browser, chrome or screens kit, or of a monitor |
| `recent` | the newest images in the folders captures land in |

Each runs with no model too: `ask-kit run images diff a=before.png b=after.png`, or
`ask(do: "images.ocr", params: { file })` from an agent.

Roles: `describe` for what images show and where, `compare` for a candidate against a reference, and
`screen-review` for a page or screen.

## Private pictures

The kit sends an image to the vision model that answers the question, through the claude CLI on your own
Claude account. On an ask-kit host whose REPL has `view(path)`, it can also go to the investigator's own
model, which is whatever backend ask-kit is set to use. The kit never uploads an image to any other service, never
publishes one and never puts image data in an answer. Its copies go to `~/.local/state/ask-kit/images/`,
one folder a day, and folders older than 14 days are deleted.

## What it can change

Annotated copies, crops, marks, diffs and sheets go to the kit's own folder. `img.save`, which copies one
of them to a path you name, needs the ask to act (`act: true`) and refuses to overwrite a file. Captures
through the other kits change nothing: a fresh headless browser for pages, a new tab in your own Chrome
that is closed again for a signed-in page (chrome kit), and a frame of a window as it is (screens kit).
Page marks send only GET and HEAD requests.

## How the models were picked

`bench/looks.mjs` runs eighteen look questions (seven describe, seven compare, four review) once on each
candidate model and grades each answer against patterns. Eleven ran on 21 December 2026, the rest on 22
December:

| Model | describe | compare | review | Mean cost of one look (describe, compare, review) |
|---|---|---|---|---|
| Claude Haiku | 7/7 | 2/3, then 7/7 | 3/4 | $0.0012, $0.0018, $0.0018 |
| Claude Opus, low effort | 7/7 | 7/7 | 4/4 | $0.039, $0.057, $0.055 |

On 21 December Haiku missed one compare: given a drawing and a copy moved 3 px to the right, it saw the
move and listed it as a failing feature. The compare instructions then gained a line saying that a move,
scale or crop of the whole picture is not a feature. On 22 December, with that line, Haiku passed all
seven compare questions: the three from 21 December run again, and four new ones that both models ran
once. The new ones are a page with one table cell changed, a drawing scaled to 92%, the same drawing with
one figure changed from 1500 to 1550 (254 pixels), and the same drawing with one dimension tick moved
14 px, about 60 mm at its scale. Both models named the moved tick and its position. A compare is always a
look of its own: the model that judges gets the two pictures and the question it is asked, without the
calling session's conversation.

The review screens are bench pages with faults put in on purpose, each first measured on the page:

- a library page whose table runs 250 px past a phone screen, with grey small print at 3.25:1 contrast and
  a 38 px button (graded on the table only);
- a lodgings page with an empty column, a section heading smaller than the card titles under it, pills and
  a left-border highlight;
- a rates page with prices printed over their text, a button too narrow for its label and 10 px small print;
- a page with none of these faults.

On the lodgings and rates pages, Opus at low effort listed every fault as `block` or `fix`. Haiku listed
the empty column and the heading only as notes, and did not name the pills or the left border as faults.
On the library page both called the table a `block`; Opus listed the button and the small print as notes,
and Haiku called the button a `fix` and the small print a note. Neither put a `block` on the page without
faults.

The 22 December answers were graded twice. The patterns written before the run failed both models on the
rates page. Both had described the button as too narrow for its label, with the text at its right edge,
and the pattern wanted the label called cut off. The label is cut exactly at a space, so the screenshot
shows a whole-looking label and no cut letter. Haiku also gave the small print as 8 px, which the
small-print pattern did not accept.

After the answers were read, the button and small-print patterns were widened to what the screenshot
shows, and a rule was added for the lodgings and rates pages: a fault counts as found only when the answer
lists it as `block` or `fix`. Graded again with these, Opus's rates answer went from fail to pass, Haiku's rates answer
from fail to pass, and Haiku's lodgings answer from pass to fail.

So describe and compare run on Haiku, and review runs on Opus at low effort (`LOOK` in `images.mjs`). The
answers are in `bench/results/`: `looks-2026-12-21T19-49-25.json`, `looks-2026-12-22T06-23-18.json` (review,
first grading) with its `-regraded` copy, and the compare runs of 22 December (`looks-2026-12-22T06-5*`).

## Whole-kit bench

`bench/questions.json` holds thirteen questions and two script runs for the whole kit through its
investigator (`ask-kit kit test images`). On 21 December 2026 all 15 passed, with the investigator on Gemini
through the Antigravity CLI (the default backend on the machine the bench ran on): a median of 22 s and 2
REPL cells a question. Inside that run the kit made twelve looks for $0.123 in all: nine describe looks on
Haiku at $0.0015 each, two compare looks on Opus at $0.051 each, and one review look on Haiku (review ran
on Haiku until 22 December) at $0.0064, which also read the owner's recorded verdicts on visual work (the
file the `TASTE_FILE` setting names). The answers are in `bench/results/kit-test-2026-12-21.json`, with a
pass or fail for each.

## Cost of an image question

A question through the kit costs three things: the look, the investigator, and carrying the answer, which
is all the calling session keeps. Three questions asked through `ask` on bench pictures on 21 December got
answers of about 260 to 430 tokens, which cost $0.005 to $0.008 to carry at the rate the images were
carried. The instructions now ask for about 150 words unless the question asks for a list; on 22 December
two describe answers ran 115 and 141 words, and a review answer 263. A look costs $0.0008 to $0.0025 on Haiku and $0.023 to $0.084 on Opus at low effort (the
bench runs above). With Haiku as the investigator, a question that made two looks cost $0.0021 for the
investigator; on the Antigravity CLI the investigator has no per-call price. The table adds all three, with
the investigator on Haiku:

| Question | Through the kit | Reading the images in an Opus main session |
|---|---|---|
| Describe one image | about $0.01 | $0.025 |
| Describe two images | about $0.01 | $0.050 |
| Compare two images | about $0.01 | $0.050 |
| Review a phone and a desktop screenshot (the look runs on Opus) | $0.05 to $0.09 | $0.050 |
