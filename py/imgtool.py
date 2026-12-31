"""Image measurements and annotated copies for the images kit.

    .venv/bin/python py/imgtool.py <command> '<json params>'

Prints one JSON object. Every position is in the source image's pixels, x to the right and y down from
the top left corner. A grid cell is a column letter and a row number (B3 is the second column, third
row). Annotated copies, crops and sheets are written to params["scratch"] and come back as paths.
Commands: info, grid, crop, marks, ocr, colour, measure, diff, sheet.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

SHOWN = 1568            # the long side a vision model sees at most; annotated copies are drawn at this size
GROUND = (27, 32, 42)   # transparent pixels are laid on this dark ground
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
PALETTE = [(255, 64, 64), (0, 200, 255), (255, 200, 0), (0, 230, 120), (255, 80, 220), (255, 140, 0), (140, 120, 255), (255, 255, 255)]


# ---------- loading and naming

def load(path):
    if not path or not os.path.isfile(os.path.expanduser(path)):
        raise SystemExit(json.dumps({"error": f"no image file at {path}"}))
    im = Image.open(os.path.expanduser(path))
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "P") and ("transparency" in im.info or im.mode != "P"):
        im = im.convert("RGBA")
        back = Image.new("RGBA", im.size, GROUND + (255,))
        back.alpha_composite(im)
        return back.convert("RGB")
    return im.convert("RGB")


def out_path(p, src, tag, ext=None):
    scratch = os.path.expanduser(p.get("scratch") or os.path.join(tempfile.gettempdir(), "ask-kit-images"))
    os.makedirs(scratch, exist_ok=True)
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", os.path.splitext(os.path.basename(src))[0])[:60]
    h = hashlib.sha1(json.dumps({k: v for k, v in p.items() if k != "scratch"}, sort_keys=True, default=str).encode()).hexdigest()[:6]
    if ext is None:
        ext = ".jpg" if os.path.splitext(src)[1].lower() in (".jpg", ".jpeg") else ".png"
    return os.path.join(scratch, f"{stem}-{tag}-{h}{ext}")


def save(im, path):
    if path.endswith(".jpg"):
        im.save(path, quality=90)
    else:
        im.save(path, optimize=True)
    return path


def font(size):
    for name in ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "Arial Bold.ttf", "Arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def label(draw, xy, text, size, fill=(255, 255, 255), back=(0, 0, 0)):
    f = font(size)
    x, y = xy
    l, t, r, b = draw.textbbox((x, y), text, font=f)
    draw.rectangle((l - 3, t - 2, r + 3, b + 2), fill=back)
    draw.text((x, y), text, font=f, fill=fill)
    return r - l + 6, b - t + 4


# ---------- the grid

def grid_shape(w, h, cols=None, rows=None):
    """Cells about square: the short side gets 5, the long side as many as fit, at most 16 across or down."""
    if cols and rows:
        return int(cols), int(rows)
    s = min(w, h) / 5
    c = int(cols) if cols else max(2, min(16, round(w / s)))
    r = int(rows) if rows else max(2, min(16, round(h / s)))
    return c, r


def cell_name(c, r):
    return f"{LETTERS[c]}{r + 1}"


def cell_box(name, w, h, cols, rows):
    m = re.fullmatch(r"([A-Za-z])(\d+)", name.strip())
    if not m:
        raise SystemExit(json.dumps({"error": f"{name} is not a cell name such as B3"}))
    c, r = LETTERS.index(m.group(1).upper()), int(m.group(2)) - 1
    if c >= cols or r >= rows or r < 0:
        raise SystemExit(json.dumps({"error": f"cell {name} is outside the {cols}x{rows} grid (A1 to {cell_name(cols - 1, rows - 1)})"}))
    cw, ch = w / cols, h / rows
    return [round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch)]


def cells_of(box, w, h, cols, rows):
    """The cells a box (x0, y0, x1, y1) covers, as "B2" or "B2:D3"."""
    x0, y0, x1, y1 = box
    cw, ch = w / cols, h / rows
    c0, r0 = min(cols - 1, max(0, int((x0 + 0.5) // cw))), min(rows - 1, max(0, int((y0 + 0.5) // ch)))
    c1, r1 = min(cols - 1, max(0, int((x1 - 0.5) // cw))), min(rows - 1, max(0, int((y1 - 0.5) // ch)))
    a, b = cell_name(c0, r0), cell_name(c1, r1)
    return a if a == b else f"{a}:{b}"


def parse_region(p, w, h, cols, rows):
    """A region from "cells" ("B2" or "B2:C3") or "box" ([x, y, w, h] or "x,y,w,h"): (x0, y0, x1, y1), name."""
    if p.get("cells"):
        parts = str(p["cells"]).upper().replace(" ", "").split(":")
        a = cell_box(parts[0], w, h, cols, rows)
        b = cell_box(parts[-1], w, h, cols, rows)
        return [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])], str(p["cells"]).upper()
    if p.get("box") is not None:
        bx = p["box"]
        if isinstance(bx, str):
            bx = [float(v) for v in re.split(r"[,\s]+", bx.strip()) if v]
        if isinstance(bx, dict):
            bx = [bx.get("x", 0), bx.get("y", 0), bx.get("width", bx.get("w", 0)), bx.get("height", bx.get("h", 0))]
        x, y, bw, bh = [int(round(v)) for v in bx]
        x0, y0, x1, y1 = max(0, x), max(0, y), min(w, x + bw), min(h, y + bh)
        if x1 <= x0 or y1 <= y0:
            raise SystemExit(json.dumps({"error": f"box {bx} is outside the {w}x{h} image"}))
        return [x0, y0, x1, y1], f"{x},{y} {bw}x{bh}"
    return [0, 0, w, h], "whole image"


def tick_step(span_src, span_out):
    """A round number of source pixels between ruler ticks, at least 60 shown pixels apart."""
    per = span_src / max(1, span_out)
    for s in (5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000):
        if s / per >= 60:
            return s
    return 10000


def annotate(im, cols, rows, origin=(0, 0), unit=1, grid=True, max_side=SHOWN):
    """A copy scaled to fit max_side, framed by rulers in source pixels and, with grid, the labelled grid.
    origin: the source pixel at the copy's top left; unit: image pixels per source pixel (an enlarged crop)."""
    w, h = im.size
    scale = min(1.0, max_side / max(w, h))
    sw, sh = max(1, round(w * scale)), max(1, round(h * scale))
    shown = im.resize((sw, sh), Image.LANCZOS) if scale < 1 else im.copy()
    return frame(shown, scale * unit, origin, cols, rows, grid), scale


def frame(shown, k, origin=(0, 0), cols=0, rows=0, grid=True):
    """Puts a shown picture in a frame: pixel rulers on the top and left in source pixels (k shown pixels per
    source pixel, origin the source pixel at the top left), column letters and row numbers beside them, and
    the grid lines with small cell names inside. Nothing in the frame covers the picture but the grid."""
    sw, sh = shown.size
    fs = max(12, min(18, round(min(sw, sh) / 40)))
    f = font(fs)
    small = font(max(11, fs - 2))
    probe = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    tw = lambda t, ft=f: probe.textlength(t, font=ft)
    ox, oy = origin
    span_x, span_y = sw / k, sh / k
    left_rule = int(tw(str(int(oy + span_y)))) + 12
    names_w = int(tw(str(rows))) + 10 if grid else 0
    names_h = fs + 8 if grid else 0
    top = fs + 10 + names_h
    left = left_rule + names_w
    right = int(tw(str(int(ox + span_x))) / 2) + 6
    canvas = Image.new("RGB", (left + sw + right, top + sh + 6), (20, 20, 20))
    canvas.paste(shown, (left, top))
    d = ImageDraw.Draw(canvas)
    ink = (230, 230, 230)
    for axis in ("x", "y"):
        span, out, start = (span_x, sw, ox) if axis == "x" else (span_y, sh, oy)
        step = tick_step(span, out)
        v = (start // step + 1) * step if start % step else start
        while v <= start + span + 1e-6:
            t = str(int(v))
            if axis == "x":
                pos = left + (v - start) * k
                d.line((pos, top - 7, pos, top), fill=ink)
                tx = min(max(left - left_rule + 2, pos - tw(t) / 2), canvas.size[0] - tw(t) - 2)
                d.text((tx, 3), t, font=f, fill=ink)
            else:
                pos = top + (v - start) * k
                d.line((left - 7, pos, left, pos), fill=ink)
                ty = min(max(top - fs // 2, pos - fs / 2 - 2), canvas.size[1] - fs - 4)
                d.text((left_rule - 6 - tw(t) + 0, ty), t, font=f, fill=ink)
            v += step
    if grid and cols and rows:
        cw, ch = sw / cols, sh / rows
        yellow = (255, 220, 0)
        for c in range(cols):
            n = LETTERS[c]
            d.text((left + c * cw + cw / 2 - tw(n) / 2, fs + 9), n, font=f, fill=yellow)
        for r in range(rows):
            n = str(r + 1)
            d.text((left_rule + names_w / 2 - tw(n) / 2 - 3, top + r * ch + ch / 2 - fs / 2 - 2), n, font=f, fill=yellow)
        for c in range(1, cols):
            x = left + c * cw
            d.line((x, top, x, top + sh), fill=(0, 0, 0), width=3)
            d.line((x, top, x, top + sh), fill=yellow, width=1)
        for r in range(1, rows):
            y = top + r * ch
            d.line((left, y, left + sw, y), fill=(0, 0, 0), width=3)
            d.line((left, y, left + sw, y), fill=yellow, width=1)
        for c in range(cols):
            for r in range(rows):
                d.text((left + c * cw + 3, top + r * ch + 2), cell_name(c, r), font=small, fill=yellow, stroke_width=1, stroke_fill=(0, 0, 0))
    return canvas


def close_ups(im, src, p, cols, rows):
    """A large image cut into at most 6 overlapping pieces, each shown at or near its own size."""
    w, h = im.size
    side = 1700
    while -(-w // side) * -(-h // side) > 6:
        side = round(side * 1.1)
    nx, ny = -(-w // side), -(-h // side)
    out = []
    for r in range(ny):
        for c in range(nx):
            box = [max(0, round(c * w / nx) - 40), max(0, round(r * h / ny) - 40), min(w, round((c + 1) * w / nx) + 40), min(h, round((r + 1) * h / ny) + 40)]
            canvas, scale = annotate(im.crop(box), 0, 0, origin=(box[0], box[1]), grid=False)
            out.append({"path": save(canvas, out_path(p, src, f"part{len(out) + 1}", ".jpg")), "cells": cells_of(box, w, h, cols, rows),
                        "box": {"x": box[0], "y": box[1], "width": box[2] - box[0], "height": box[3] - box[1]}, "shownScale": round(scale, 3)})
    return out


def cmd_grid(p):
    src = p["file"]
    im = load(src)
    w, h = im.size
    cols, rows = grid_shape(w, h, p.get("cols"), p.get("rows"))
    up = max(1, min(4, SHOWN // max(w, h)))   # a small photo is enlarged: at its own size a vision model misses what is in it
    big = im.resize((w * up, h * up), Image.LANCZOS) if up > 1 else im
    canvas, scale = annotate(big, cols, rows, unit=up)
    path = save(canvas, out_path(p, src, "grid"))
    cw, ch = w / cols, h / rows
    out = {"file": src, "width": w, "height": h, "path": path, "cols": cols, "rows": rows,
           "cells": f"A1 to {cell_name(cols - 1, rows - 1)}, each {round(cw)}x{round(ch)} px: column letter, row number; cell B3 spans x {round(cw)}-{round(2 * cw)}, y {round(2 * ch)}-{round(3 * ch)}",
           "shownScale": round(scale * up, 3),
           "note": "the copy has rulers in source pixels along the top and left edge; name places by cell or by those pixels"}
    if scale * up < 0.6:
        out["closeUps"] = close_ups(im, src, p, cols, rows)
        out["note"] += f". It is shown at {round(scale * up * 100)}% and loses small parts: judge from the closeUps, which cover the whole image at a larger size with source pixels on their rulers"
    return out


def cmd_crop(p):
    src = p["file"]
    im = load(src)
    w, h = im.size
    cols, rows = grid_shape(w, h, p.get("cols"), p.get("rows"))
    box, name = parse_region(p, w, h, cols, rows)
    pad = int(p.get("pad", 0))
    box = [max(0, box[0] - pad), max(0, box[1] - pad), min(w, box[2] + pad), min(h, box[3] + pad)]
    part = im.crop(box)
    if p.get("contrast"):   # faint digits on a display: grey, with the darkest and lightest 1% stretched to black and white
        part = ImageOps.autocontrast(part.convert("L"), cutoff=1).convert("RGB")
    pw, ph = part.size
    up = 1
    while max(pw, ph) * up * 2 <= 1000 and up < 4:   # small crops are enlarged so small text and edges are read at full size
        up *= 2
    if up > 1:
        part = part.resize((pw * up, ph * up), Image.LANCZOS)
    sub_cols, sub_rows = grid_shape(pw, ph)
    canvas, scale = annotate(part, sub_cols, sub_rows, origin=(box[0], box[1]), unit=up, grid=bool(p.get("grid")))
    path = save(canvas, out_path(p, src, "crop"))
    return {"file": src, "region": name, "box": {"x": box[0], "y": box[1], "width": box[2] - box[0], "height": box[3] - box[1]},
            "cells": cells_of(box, w, h, cols, rows), "grid": f"{cols}x{rows}", "path": path, "enlarged": up,
            "note": "full-resolution crop" + (f", enlarged {up}x" if up > 1 else "") + "; its rulers read pixels of the whole source image"}


# ---------- numbered marks

def cmd_marks(p):
    src = p["file"]
    im = load(src)
    w, h = im.size
    items = p.get("items") or []
    if isinstance(items, str):
        items = json.loads(open(os.path.expanduser(items)).read()) if os.path.isfile(os.path.expanduser(items)) else json.loads(items)
    scale = min(1.0, SHOWN / max(w, h))
    shown = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS) if scale < 1 else im.copy()
    d = ImageDraw.Draw(shown)
    fs = max(12, min(20, round(min(shown.size) / 45)))
    legend = []
    cols, rows = grid_shape(w, h, p.get("cols"), p.get("rows"))
    for i, it in enumerate(items[:150]):
        b = it.get("box") or it
        x, y = float(b.get("x", 0)), float(b.get("y", 0))
        bw, bh = float(b.get("width", b.get("w", 0))), float(b.get("height", b.get("h", 0)))
        if bw <= 0 or bh <= 0 or x >= w or y >= h or x + bw <= 0 or y + bh <= 0:
            continue
        n = it.get("n", len(legend) + 1)
        col = PALETTE[(n - 1) % len(PALETTE)]
        x0, y0, x1, y1 = x * scale, y * scale, (x + bw) * scale, (y + bh) * scale
        W, H = shown.size
        d.rectangle((max(0, x0), max(0, y0), min(W - 1, x1), min(H - 1, y1)), outline=(0, 0, 0), width=4)
        d.rectangle((max(0, x0), max(0, y0), min(W - 1, x1), min(H - 1, y1)), outline=col, width=2)
        for edge, past in (("right", x1 > W + 1), ("left", x0 < -1), ("bottom", y1 > H + 1)):
            if past:   # the box runs past the picture: an arrow on that edge points the way it goes on
                my, mx = (max(0, y0) + min(H, y1)) / 2, (max(0, x0) + min(W, x1)) / 2
                a = max(6, fs // 2)
                tri = {"right": [(W - 1, my), (W - 1 - a, my - a), (W - 1 - a, my + a)],
                       "left": [(0, my), (a, my - a), (a, my + a)],
                       "bottom": [(mx, H - 1), (mx - a, H - 1 - a), (mx + a, H - 1 - a)]}[edge]
                d.polygon(tri, fill=col, outline=(0, 0, 0))
        tag = str(n)
        tw_ = d.textlength(tag, font=font(fs)) + 6
        if x0 >= tw_ + 4:                       # left of the box, at its top
            tx, ty = x0 - tw_ - 3, max(0, y0)
        elif y0 >= fs + 8:                      # above the box
            tx, ty = max(0, x0), y0 - fs - 7
        else:                                   # inside its top left corner
            tx, ty = max(0, x0) + 2, max(0, y0) + 2
        label(d, (tx + 3, ty + 1), tag, fs, fill=(0, 0, 0), back=col)
        entry = {"n": n, **{k: v for k, v in it.items() if k not in ("box", "x", "y", "width", "height", "w", "h", "n")},
                 "box": {"x": round(x), "y": round(y), "width": round(bw), "height": round(bh)},
                 "cells": cells_of((x, y, x + bw, y + bh), w, h, cols, rows)}
        legend.append(entry)
    path = save(frame(shown, scale, (0, 0), grid=False), out_path(p, src, "marks"))
    return {"file": src, "width": w, "height": h, "path": path, "marks": legend, "grid": f"{cols}x{rows}",
            "note": "each mark is a numbered box with rulers in source pixels; an arrow on an edge means the box runs on past it; name an element by its number"}


# ---------- OCR

def tesseract(img, psm):
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as t:
        img.save(t.name)
        name = t.name
    try:
        r = subprocess.run(["tesseract", name, "stdout", "--psm", str(psm), "-l", "eng", "tsv"], capture_output=True, text=True, timeout=120)
    finally:
        os.unlink(name)
    if r.returncode != 0:
        raise SystemExit(json.dumps({"error": "tesseract failed: " + r.stderr.strip()[:300]}))
    rows = [l.split("\t") for l in r.stdout.splitlines()[1:]]
    return [x for x in rows if len(x) == 12 and x[0] == "5" and x[11].strip()]


def cmd_ocr(p):
    src = p["file"]
    im = load(src)
    w, h = im.size
    cols, rows = grid_shape(w, h, p.get("cols"), p.get("rows"))
    box, name = parse_region(p, w, h, cols, rows)
    part = im.crop(box).convert("L")
    up = 3 if max(part.size) < 700 else 2 if max(part.size) < 2200 else 1
    if up > 1:
        part = part.resize((part.size[0] * up, part.size[1] * up), Image.LANCZOS)
    a = np.asarray(part, np.float32)
    inverted = a.mean() < 115   # tesseract reads dark text on light ground; light text on a dark screen is inverted first
    if inverted:
        part = ImageOps.invert(part)
    # tesseract's page layout (psm 3) reads paragraphs well and skips text it takes for a picture, such as the
    # figures on a drawing; sparse text (psm 11) finds those. Words from 11 that no word from 3 covers are added.
    words = [x + ["3"] for x in tesseract(part, 3)]
    def covers(a, b):
        ax, ay, aw, ah = (int(v) for v in a[6:10])
        bx, by, bw, bh = (int(v) for v in b[6:10])
        return min(ax + aw, bx + bw) - max(ax, bx) > 0.3 * min(aw, bw) and min(ay + ah, by + bh) - max(ay, by) > 0.3 * min(ah, bh)
    extra = [x + ["11"] for x in tesseract(part, 11)
             if float(x[10]) >= 60 and re.search(r"[A-Za-z0-9]{2}", x[11]) and not any(covers(x, y) for y in words)]
    words += extra
    psm = "3, and 11 for %d more words" % len(extra) if extra else 3
    lines = {}
    for x in words:
        key = (x[12], x[2], x[3], x[4])
        left, top, ww, hh, conf = int(x[6]) / up, int(x[7]) / up, int(x[8]) / up, int(x[9]) / up, float(x[10])
        L = lines.setdefault(key, {"words": [], "box": [1e9, 1e9, -1, -1], "conf": []})
        L["words"].append(x[11])
        L["conf"].append(conf)
        bx = L["box"]
        bx[0], bx[1] = min(bx[0], left + box[0]), min(bx[1], top + box[1])
        bx[2], bx[3] = max(bx[2], left + ww + box[0]), max(bx[3], top + hh + box[1])
    out = []
    for L in sorted(lines.values(), key=lambda v: (round(v["box"][1] / 8), v["box"][0])):
        b = L["box"]
        t = " ".join(L["words"])
        if sum(L["conf"]) / len(L["conf"]) < 45 and (len(t) < 6 or not re.search(r"[A-Za-z0-9]{3}", t)):
            continue   # specks and picture edges read as letters
        out.append({"text": " ".join(L["words"]), "box": {"x": round(b[0]), "y": round(b[1]), "width": round(b[2] - b[0]), "height": round(b[3] - b[1])},
                    "cells": cells_of(b, w, h, cols, rows), "conf": round(sum(L["conf"]) / len(L["conf"]))})
    low = [o for o in out if o["conf"] < 60]
    return {"file": src, "region": name, "grid": f"{cols}x{rows}", "lines": out[: int(p.get("max", 120))], "lineCount": len(out),
            "text": "\n".join(o["text"] for o in out)[:6000], "enlarged": up, "inverted": bool(inverted), "psm": psm,
            "note": f"tesseract; {len(low)} lines under 60% confidence: check those against a crop" if low else "tesseract"}


# ---------- colour

def hexc(rgb):
    return "#%02x%02x%02x" % tuple(int(round(v)) for v in rgb[:3])


def parse_hex(s):
    s = str(s).strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if not re.fullmatch(r"[0-9a-fA-F]{6}", s):
        raise SystemExit(json.dumps({"error": f"{s} is not a colour such as #ff0000"}))
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def lum(rgb):
    c = np.asarray(rgb[:3], np.float64) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return float(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])


def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return round((la + 0.05) / (lb + 0.05), 2)


def verdict(r):
    return {"ratio": r, "AA normal text (4.5)": r >= 4.5, "AA large text (3)": r >= 3, "AAA normal text (7)": r >= 7}


def top_colours(part, n=6):
    """The commonest colours, shades closer than 30 levels merged into the commoner one."""
    part = part.copy()
    part.thumbnail((400, 400))
    q = part.quantize(colors=16, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    total = part.size[0] * part.size[1]
    kept = []
    for c, i in sorted(q.getcolors(), reverse=True):
        rgb = np.asarray(pal[i * 3: i * 3 + 3], np.float64)
        near = next((k for k in kept if np.abs(k[0] - rgb).max() < 30), None)
        if near is not None:
            near[1] += c
        else:
            kept.append([rgb, c])
    kept.sort(key=lambda k: -k[1])
    return [{"hex": hexc(rgb), "share": round(c / total, 3)} for rgb, c in kept[:n] if c / total >= 0.003]


def cmd_colour(p):
    out = {}
    if p.get("pair"):
        a, b = [parse_hex(x) for x in (p["pair"] if isinstance(p["pair"], list) else re.split(r"[,\s]+", p["pair"].strip()))[:2]]
        out["contrast"] = verdict(ratio(a, b))
        if not p.get("file"):
            return out
    src = p["file"]
    im = load(src)
    w, h = im.size
    cols, rows = grid_shape(w, h, p.get("cols"), p.get("rows"))
    out.update({"file": src, "width": w, "height": h, "grid": f"{cols}x{rows}"})
    a = np.asarray(im, np.int32)
    if p.get("at"):
        pts = p["at"]
        if isinstance(pts, str):
            pts = [[float(v) for v in s.split(",")] for s in re.split(r"[;\s]+", pts.strip()) if s]
        samples = []
        for x, y in pts:
            x, y = int(x), int(y)
            if not (0 <= x < w and 0 <= y < h):
                raise SystemExit(json.dumps({"error": f"point {x},{y} is outside the {w}x{h} image (x 0-{w - 1}, y 0-{h - 1})"}))
            patch = a[max(0, y - 1): y + 2, max(0, x - 1): x + 2].reshape(-1, 3)
            samples.append({"at": [x, y], "hex": hexc(np.median(patch, axis=0)), "cells": cells_of((x, y, x + 1, y + 1), w, h, cols, rows)})
        out["samples"] = samples
        if len(samples) == 2:
            out["contrast"] = verdict(ratio(parse_hex(samples[0]["hex"]), parse_hex(samples[1]["hex"])))
    if p.get("find"):
        want = np.asarray(parse_hex(p["find"]), np.int32)
        tol = float(p.get("tolerance", 60))
        dist = np.sqrt(((a - want) ** 2).sum(axis=2))
        hit = dist <= tol
        n = int(hit.sum())
        res = {"colour": hexc(want), "tolerance": tol, "pixels": n, "share": round(n / (w * h), 5)}
        if n:
            ys, xs = np.nonzero(hit)
            res["box"] = {"x": int(xs.min()), "y": int(ys.min()), "width": int(xs.max() - xs.min() + 1), "height": int(ys.max() - ys.min() + 1)}
            res["centre"] = [int(xs.mean()), int(ys.mean())]
            cw, ch = w / cols, h / rows
            per = {}
            for cx, cy in zip((xs // cw).astype(int), (ys // ch).astype(int)):
                k = cell_name(min(cx, cols - 1), min(cy, rows - 1))
                per[k] = per.get(k, 0) + 1
            res["cells"] = [{"cell": k, "pixels": v} for k, v in sorted(per.items(), key=lambda kv: -kv[1])][:12]
            res["groups"] = groups(hit, w, h, cols, rows, block=max(4, min(w, h) // 120))[:8]
        out["find"] = res
    if p.get("cells") or p.get("box") or not (p.get("at") or p.get("find")):
        box, name = parse_region(p, w, h, cols, rows)
        part = im.crop(box)
        tc = top_colours(part)
        reg = {"region": name, "cells": cells_of(box, w, h, cols, rows), "colours": tc}
        if len(tc) >= 2:   # the two commonest colours are taken as ground and text (or mark)
            reg["contrastOfTopTwo"] = verdict(ratio(parse_hex(tc[0]["hex"]), parse_hex(tc[1]["hex"])))
        out["region"] = reg
    return out


def groups(mask, w, h, cols, rows, block=8):
    """Separate patches of a mask: bounding boxes of joined blocks, largest first."""
    H, W = mask.shape
    gh, gw = (H + block - 1) // block, (W + block - 1) // block
    pad = np.zeros((gh * block, gw * block), bool)
    pad[:H, :W] = mask
    g = pad.reshape(gh, block, gw, block).any(axis=(1, 3))
    seen = np.zeros_like(g)
    out = []
    for i in range(gh):
        for j in range(gw):
            if g[i, j] and not seen[i, j]:
                stack, cells = [(i, j)], []
                seen[i, j] = True
                while stack:
                    y, x = stack.pop()
                    cells.append((y, x))
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            yy, xx = y + dy, x + dx
                            if 0 <= yy < gh and 0 <= xx < gw and g[yy, xx] and not seen[yy, xx]:
                                seen[yy, xx] = True
                                stack.append((yy, xx))
                ys = [c[0] for c in cells]
                xs = [c[1] for c in cells]
                x0, y0, x1, y1 = min(xs) * block, min(ys) * block, min(W, (max(xs) + 1) * block), min(H, (max(ys) + 1) * block)
                px = int(mask[y0:y1, x0:x1].sum())
                out.append({"box": {"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0}, "cells": cells_of((x0, y0, x1, y1), w, h, cols, rows), "pixels": px})
    return sorted(out, key=lambda o: -o["pixels"])


# ---------- lightness and blur

def lightness(a):
    """CIE L* (0 black to 100 white) of an RGB array."""
    c = a.astype(np.float64) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    y = 0.2126 * c[..., 0] + 0.7152 * c[..., 1] + 0.0722 * c[..., 2]
    return np.where(y > 216 / 24389, 116 * np.cbrt(y) - 16, y * 24389 / 27)


def sharpness(gray):
    """Variance of the Laplacian: high where edges are crisp, low where the picture is soft or blurred."""
    g = gray.astype(np.float64)
    if g.shape[0] < 3 or g.shape[1] < 3:
        return 0.0
    lap = g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] - 4 * g[1:-1, 1:-1]
    return float(lap.var())


def cmd_measure(p):
    src = p["file"]
    im = load(src)
    w, h = im.size
    cols, rows = grid_shape(w, h, p.get("cols"), p.get("rows"))
    a = np.asarray(im)
    L = lightness(a)
    gray = np.asarray(im.convert("L"))
    whole = sharpness(gray)
    def one(box, name):
        x0, y0, x1, y1 = box
        l = L[y0:y1, x0:x1]
        s = sharpness(gray[y0:y1, x0:x1])
        return {"region": name, "cells": cells_of(box, w, h, cols, rows), "lightness": round(float(l.mean()), 1), "lightnessSpread": round(float(l.std()), 1),
                "darkShare": round(float((l < 15).mean()), 3), "lightShare": round(float((l > 95).mean()), 3),
                "sharpness": round(s, 1), "sharpnessAgainstWhole": round(s / whole, 2) if whole else None}
    boxes = p.get("regions") or []
    out = {"file": src, "width": w, "height": h, "grid": f"{cols}x{rows}", "whole": one([0, 0, w, h], "whole image")}
    if p.get("cells") or p.get("box"):
        out["regions"] = [one(*parse_region(p, w, h, cols, rows))]
    elif boxes:
        out["regions"] = [one(*parse_region(b if isinstance(b, dict) else {"cells": b}, w, h, cols, rows)) for b in boxes[:24]]
    else:   # a map of the grid: lightness and sharpness per cell
        cells = []
        for r in range(rows):
            for c in range(cols):
                box = cell_box(cell_name(c, r), w, h, cols, rows)
                m = one(box, cell_name(c, r))
                cells.append({"cell": m["region"], "lightness": m["lightness"], "sharpnessAgainstWhole": m["sharpnessAgainstWhole"]})
        out["cells"] = cells
        out["darkest"] = min(cells, key=lambda c: c["lightness"])["cell"]
        out["lightest"] = max(cells, key=lambda c: c["lightness"])["cell"]
        out["softest"] = min(cells, key=lambda c: c["sharpnessAgainstWhole"] or 0)["cell"]
    out["note"] = "lightness is CIE L* (0 black, 100 white); sharpness is the variance of the Laplacian, and against-whole below about 0.3 is soft or blurred for its content"
    return out


# ---------- diff and alignment

def edges(im):
    a = np.asarray(im.convert("L"), np.float32)
    gy, gx = np.gradient(a)
    g = np.maximum(np.hypot(gx, gy) - 6, 0)   # below 6 levels a step is JPEG noise, whose 8x8 blocks never move
    return g / (g + 8)


def phase(p, q, at=None):
    """How far q is shifted against p: (dx right, dy down, how sure). How sure is the peak's height over the
    rest of the correlation surface in standard deviations: above about 8 the match is clear."""
    win = np.outer(np.hanning(p.shape[0]), np.hanning(p.shape[1]))
    f = np.conj(np.fft.fft2((p - p.mean()) * win)) * np.fft.fft2((q - q.mean()) * win)
    c = np.fft.ifft2(f / (np.abs(f) + 1e-3 * np.abs(f).max())).real
    k = np.unravel_index(c.argmax(), c.shape)
    dy, dx = [v - n if v > n // 2 else v for v, n in zip(k, c.shape)]
    sure = round(float((c.max() - c.mean()) / (c.std() + 1e-12)), 1)
    if at is None:
        return int(dx), int(dy), sure
    # how well the shift `at` (dx, dy) fits this part, against its own best: near 1 when it fits as well
    fit = float((c[at[1] % c.shape[0], at[0] % c.shape[1]] - c.mean()) / (c.max() - c.mean() + 1e-12))
    return int(dx), int(dy), sure, round(fit, 2)


def cmd_diff(p):
    a_path, b_path = p["a"], p["b"]
    A, B = load(a_path), load(b_path)
    w, h = A.size
    scaled = None
    if B.size != A.size:
        scaled = f"{B.size[0]}x{B.size[1]} scaled to {w}x{h}"
        B = B.resize(A.size, Image.LANCZOS)
    ea, eb = edges(A), edges(B)
    gdx, gdy, sure = phase(ea, eb)
    across, down = 8, 6
    ph, pw = h // down, w // across
    parts = []
    for i in range(down):
        for j in range(across):
            s = (slice(i * ph, (i + 1) * ph), slice(j * pw, (j + 1) * pw))
            pa, pb = ea[s], eb[s]
            if min(pa.std(), pb.std()) < .04:
                continue
            dx, dy, c, fit = phase(pa, pb, (gdx, gdy))
            parts.append({"part": f"{LETTERS[j]}{i + 1}", "dx": dx, "dy": dy, "sure": c, "fitOfWholeShift": fit})
    # a part is shifted otherwise when its own best shift is clear and the whole picture's shift fits it badly
    # (a straight line or a repeating pattern fits many shifts equally, so it is not counted)
    off = [x for x in parts if max(abs(x["dx"] - gdx), abs(x["dy"] - gdy)) > 1 and x["sure"] >= 8 and x["fitOfWholeShift"] < 0.6]
    # undo the shift found for the whole picture, then compare what overlaps
    a = np.asarray(A, np.int32)
    b = np.asarray(B, np.int32)
    x0, x1 = max(0, gdx), min(w, w + gdx)
    y0, y1 = max(0, gdy), min(h, h + gdy)
    da = a[y0 - gdy:y1 - gdy, x0 - gdx:x1 - gdx]
    db = b[y0:y1, x0:x1]
    diff = np.abs(da - db).max(axis=2)
    thr = int(p.get("threshold", 40))
    mask = np.zeros((h, w), bool)
    mask[y0 - gdy:y1 - gdy, x0 - gdx:x1 - gdx] = diff > thr
    cols, rows = grid_shape(w, h, p.get("cols"), p.get("rows"))
    regions = groups(mask, w, h, cols, rows, block=max(4, min(w, h) // 100))
    regions = [r for r in regions if r["pixels"] >= max(12, w * h // 200000)][:12]
    # picture: A in grey, changed pixels red, numbered boxes on the regions
    shown = Image.fromarray(np.stack([np.asarray(A.convert("L"))] * 3, axis=2) // 2 + 40)
    over = np.asarray(shown).copy()
    over[mask] = (255, 40, 40)
    pic = Image.fromarray(over)
    for n, r in enumerate(regions, 1):
        r["n"] = n
    items = [{"n": r["n"], "box": r["box"]} for r in regions]
    pic_path = out_path(p, a_path, "diff", ".png")
    save(pic, pic_path)
    marked = cmd_marks({"file": pic_path, "items": items, "scratch": p.get("scratch")})["path"] if items else pic_path
    return {"a": a_path, "b": b_path, "size": f"{w}x{h}", "bScaled": scaled,
            "shift": {"dx": gdx, "dy": gdy, "sure": sure, "says": "B lies %s and %s of A" % (f"{abs(gdx)} px {'right' if gdx > 0 else 'left'}" if gdx else "0 px across", f"{abs(gdy)} px {'down' if gdy > 0 else 'up'}" if gdy else "0 px down")},
            "aligned": gdx == 0 and gdy == 0 and not off,
            "partsChecked": len(parts), "partsShiftedOtherwise": off[:16],
            "changedShare": round(float(mask.mean()), 5), "threshold": thr, "regions": regions, "path": marked, "grid": f"{cols}x{rows}",
            "note": "the shift is found from edges by phase correlation over the whole picture and over 8x6 parts; regions are what still differs after undoing that shift, numbered on the picture"}


# ---------- contact sheet

def cmd_sheet(p):
    files = p.get("files") or []
    if isinstance(files, str):
        files = [files]
    found = []
    for f in files:
        f = os.path.expanduser(f)
        if os.path.isdir(f):
            found += sorted(os.path.join(f, n) for n in os.listdir(f) if n.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".gif")))
        else:
            found.append(f)
    found = found[: int(p.get("max", 48))]
    if not found:
        raise SystemExit(json.dumps({"error": "sheet needs files or a folder of images"}))
    n = len(found)
    cols = int(p.get("cols") or max(1, min(8, round(np.sqrt(n * 1.4)))))
    tile = int(min(480, max(160, 1560 // cols)))
    fs = max(11, min(16, tile // 22))
    th = fs + 8
    ims = []
    for f in found:
        im = load(f)
        im.thumbnail((tile, tile), Image.LANCZOS)
        ims.append(im)
    rowh = max(i.size[1] for i in ims)
    rows = (n + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tile + 6) + 6, rows * (rowh + th + 6) + 6), (24, 24, 24))
    d = ImageDraw.Draw(sheet)
    legend = []
    for k, (f, im) in enumerate(zip(found, ims)):
        r, c = divmod(k, cols)
        x, y = 6 + c * (tile + 6), 6 + r * (rowh + th + 6)
        sheet.paste(im, (x + (tile - im.size[0]) // 2, y + th))
        name = os.path.basename(f)
        label(d, (x + 2, y + 1), f"{k + 1}  {name[:max(8, tile // (fs - 3))]}", fs - 1, fill=(255, 255, 255), back=(60, 60, 60))
        legend.append({"n": k + 1, "file": f})
    path = save(sheet, out_path({**p, "files": found}, found[0], f"sheet{n}", ".jpg"))
    return {"path": path, "count": n, "cols": cols, "tiles": legend, "note": "each tile is labelled with its number and file name"}


def cmd_info(p):
    out = []
    for f in (p.get("files") or [p.get("file")]):
        f = os.path.expanduser(f)
        raw = Image.open(f)
        im = load(f)
        L = lightness(np.asarray(im))
        out.append({"file": f, "format": raw.format, "mode": raw.mode, "width": raw.size[0], "height": raw.size[1], "bytes": os.path.getsize(f),
                    "lightness": round(float(L.mean()), 1), "grid": "%dx%d" % grid_shape(*im.size),
                    "tokensIfRead": int(np.ceil(min(1, SHOWN / max(im.size)) ** 2 * im.size[0] * im.size[1] / 750))})
    return {"images": out}


COMMANDS = {"info": cmd_info, "grid": cmd_grid, "crop": cmd_crop, "marks": cmd_marks, "ocr": cmd_ocr, "colour": cmd_colour,
            "measure": cmd_measure, "diff": cmd_diff, "sheet": cmd_sheet}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        sys.exit(__doc__)
    params = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
    print(json.dumps(COMMANDS[sys.argv[1]](params), default=str))
