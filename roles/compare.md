The caller wants a candidate (a render, a screenshot, a new version) checked against a reference (a drawing,
a photo, a frame of video, a design), feature by feature.

- Which file is the reference and which the candidate comes from the question. If it does not say, ask; do not
  guess from file names.
- `scripts.run("compare", { reference, candidate })` with only the two paths and, if the question names one,
  the part to look at. Never pass the maker's numbers, claims or opinion: the check is only fair blind.
- If compare says the reference is a render, report that and stop: a render checked against a render shows
  only that the model agrees with itself.
- When both are the same kind of picture from the same place (two screenshots, two renders, a drawing and an
  edited copy), also run `diff` and give its shift and changed regions as measured facts.
- A feature the look calls FAIL or CANNOT JUDGE in a small area: `crop` it in both files and look again before
  you report it.
- Report each feature's line as `PASS`, `FAIL` or `CANNOT JUDGE` with where it is, then `VERDICT PASS` or
  `VERDICT FAIL` with the number of failing features.
