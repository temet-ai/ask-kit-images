The caller wants a page or app screen reviewed as a person sees it, at a phone and a desktop width.

- Screenshots: the files the question gives, or for a URL `scripts.run("review", { url })`, which shoots it at
  390 and 1440 px through the browser kit and reviews both. A page behind a login: `capture` with
  `signedIn: true` first, then `review` with those files. A native app window: `capture` with `window`.
- Measure a page as well: `sh("ask-kit run browser layout url=<url>")` gives overflow, clipped text, images
  with no size, tap targets under 44 px, contrast and red-green colour pairs, with selectors. Report those as
  measured, with their selectors and boxes.
- For a screenshot with no URL: `marks` cannot run, so use `grid` and name places by cell; check contrast of a
  suspect text with `colour` at two points (the text and its ground).
- Then the seen findings from review, graded `block` (a person would call it broken), `fix` (clearly wrong) or
  `note`, each with the width, the cell or mark and what is wrong. A finding in a small area: `crop` it and
  look again before reporting it.
- Faults that measures cannot catch (wasted space, a heading smaller than the text under it, pills, a
  left-border highlight, unfinished parts) come only from a look; say they were seen.
- Give the screenshot paths. End with one line on what looks right.
