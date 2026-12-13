"""Marketplace listing images v2: hook headline on the left, real Jira screenshots on the right.
Highlights 1840x900, hero 960x600. Run from the repo root: python marketplace/make_listing_v2.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "evidence" / "ui-v3-story"
OUT = ROOT / "marketplace" / "images" / "v2"
OUT.mkdir(parents=True, exist_ok=True)
F = "C:/Windows/Fonts/"
BOLD, SEMI, REG = F + "segoeuib.ttf", F + "seguisb.ttf", F + "segoeui.ttf"
NAVY, INK, SUB, BLUE, MINT, AMBER = (11, 31, 75), (9, 30, 66), (68, 84, 111), (12, 102, 228), (61, 220, 151), (255, 176, 32)
LOGO = Image.open(ROOT / "docs" / "brand" / "logo-mark-256.png").convert("RGBA")

CROP = {
    "01": (20, 250, 690, 539), "02": (20, 190, 670, 395), "03": (20, 155, 690, 539), "04": (40, 140, 1070, 535),
    "05": (20, 160, 690, 539), "06": (20, 160, 690, 539), "07": (20, 195, 690, 539), "08": (30, 60, 1075, 460),
    "10": (30, 60, 1075, 300), "11": (30, 60, 1075, 500), "12": (30, 60, 1075, 500), "13": (30, 60, 1075, 539),
}

def shot(n):
    f = next(SHOTS.glob(f"{n}-*.jpg"))
    return Image.open(f).convert("RGB").crop(CROP[n])

def font(p, s): return ImageFont.truetype(p, s)

def background(w, h):
    img = Image.new("RGB", (w, h), (250, 251, 252))
    d = ImageDraw.Draw(img)
    for y in range(0, h, 26):
        for x in range(0, w, 26):
            d.ellipse([x, y, x + 2.2, y + 2.2], fill=(214, 219, 226))
    glow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow).ellipse([int(w * .42), -int(h * .3), int(w * 1.15), int(h * 1.1)], fill=255)
    glow = glow.filter(ImageFilter.GaussianBlur(160))
    tint = Image.new("RGB", (w, h), (226, 240, 255))
    img = Image.composite(tint, img, glow.point(lambda v: int(v * .8)))
    glow2 = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow2).ellipse([int(w * .55), int(h * .55), int(w * 1.05), int(h * 1.35)], fill=255)
    glow2 = glow2.filter(ImageFilter.GaussianBlur(140))
    img = Image.composite(Image.new("RGB", (w, h), (220, 250, 236)), img, glow2.point(lambda v: int(v * .7)))
    return img

def card(img, sh, box, radius=18, chrome=True):
    """Paste a screenshot as a raised browser-style card into box=(x, y, w)."""
    x, y, w = box
    bar = 34 if chrome else 0
    r = w / sh.width
    s = sh.resize((w, int(sh.height * r)), Image.LANCZOS)
    h = s.height + bar
    shadow = Image.new("L", img.size, 0)
    ImageDraw.Draw(shadow).rounded_rectangle([x + 6, y + 22, x + w + 6, y + h + 22], radius, fill=110)
    shadow = shadow.filter(ImageFilter.GaussianBlur(26))
    img.paste(Image.new("RGB", img.size, (9, 30, 66)), (0, 0), shadow.point(lambda v: int(v * .45)))
    frame = Image.new("RGB", (w, h), (255, 255, 255))
    if chrome:
        fd = ImageDraw.Draw(frame)
        fd.rectangle([0, 0, w, bar], fill=(244, 245, 247))
        for i, c in enumerate([(255, 95, 87), (255, 189, 46), (40, 201, 64)]):
            fd.ellipse([16 + i * 20, 12, 28 + i * 20, 24], fill=c)
        fd.text((86, 7), "Jira  ·  ShakeFix", font=font(SEMI, 15), fill=(98, 111, 134))
    frame.paste(s, (0, bar))
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], radius, fill=255)
    img.paste(frame, (x, y), m)
    ImageDraw.Draw(img).rounded_rectangle([x, y, x + w - 1, y + h - 1], radius, outline=(220, 223, 228), width=2)
    return h

def wrap(d, text, f, width):
    words, lines, cur = text.split(), [], ""
    for wd in words:
        t = (cur + " " + wd).strip()
        if d.textlength(t, font=f) <= width: cur = t
        else: lines.append(cur); cur = wd
    lines.append(cur)
    return lines

def brand(img, x, y, size=46):
    lg = LOGO.resize((size, size), Image.LANCZOS)
    img.paste(lg, (x, y), lg)
    ImageDraw.Draw(img).text((x + size + 14, y + size / 2), "ShakeFix for Jira", font=font(BOLD, int(size * .58)), fill=INK, anchor="lm")

def highlight(name, kicker, title, body, chips, main, second=None, mark=None):
    W, H = 1840, 900
    img = background(W, H)
    d = ImageDraw.Draw(img)
    brand(img, 90, 70)
    x, y = 90, 200
    kf = font(BOLD, 24)
    kw = d.textlength(kicker, font=kf)
    d.rounded_rectangle([x, y, x + kw + 36, y + 44], 22, fill=(233, 242, 255))
    d.text((x + 18, y + 22), kicker, font=kf, fill=BLUE, anchor="lm")
    y += 76
    tf = font(BOLD, 64)
    for i, line in enumerate(wrap(d, title, tf, 640)):
        if mark and mark in line:
            pre = line[: line.index(mark)]
            mx = x + d.textlength(pre, font=tf)
            d.rounded_rectangle([mx - 4, y + 52, mx + d.textlength(mark, font=tf) + 4, y + 76], 6, fill=MINT)
        d.text((x, y), line, font=tf, fill=INK)
        y += 78
    y += 18
    bf = font(REG, 28)
    for line in wrap(d, body, bf, 640):
        d.text((x, y), line, font=bf, fill=SUB); y += 40
    y += 26
    cf = font(SEMI, 23)
    for c in chips:
        d.ellipse([x, y + 8, x + 18, y + 26], fill=(220, 255, 241))
        d.line([(x + 4, y + 17), (x + 8, y + 21), (x + 14, y + 12)], fill=(33, 110, 78), width=3)
        d.text((x + 32, y), c, font=cf, fill=INK); y += 42
    a = shot(main)
    if second:
        card(img, a, (800, 110, 960))
        b = shot(second)
        card(img, b, (1180, 470, 600), chrome=False)
    else:
        h0 = int(a.height * 960 / a.width) + 34
        card(img, a, (800, max(80, (H - h0) // 2), 960))
    img.save(OUT / name, optimize=True)
    return OUT / name

def hero():
    W, H = 960, 600
    img = background(W, H)
    d = ImageDraw.Draw(img)
    brand(img, 48, 40, 40)
    tf = font(BOLD, 44)
    d.text((48, 112), "Stop AI fixes from", font=tf, fill=INK)
    mark = "breaking other screens."
    d.rounded_rectangle([44, 196, 48 + d.textlength(mark, font=tf) + 4, 214], 5, fill=MINT)
    d.text((48, 164), mark, font=tf, fill=INK)
    d.text((48, 236), "1 patient reported a wrong dose. 554 saw it and said nothing.", font=font(REG, 20), fill=SUB)
    card(img, shot("04"), (48, 290, 560))
    card(img, shot("05"), (560, 300, 360), chrome=False)
    img.save(OUT / "hero-960x600.png", optimize=True)

def gallery(name, title, n, width=1500):
    W, H = 1840, 900
    img = background(W, H)
    d = ImageDraw.Draw(img)
    brand(img, 90, 60, 40)
    d.text((W // 2, 150), title, font=font(BOLD, 54), fill=INK, anchor="mm")
    a = shot(n)
    h = int(a.height * width / a.width) + 34
    if h > 680:
        width = int(width * 680 / h); h = 680
    card(img, a, ((W - width) // 2, 210, width))
    img.save(OUT / name, optimize=True)

if __name__ == "__main__":
    highlight("highlight-1-gate.png", "THE FIX GATE", "Stop AI fixes from breaking other screens",
              "Every proposed fix is checked against your code graph, file by file, before it merges.",
              ["ALLOW on the reported path", "HOLD if other screens share the file", "BLOCK if it misses the screen"],
              "03", "04", mark="breaking")
    highlight("highlight-2-victims.png", "SILENT VICTIMS", "554 saw the bug. One reported it.",
              "ShakeFix finds every user who hit the broken screen and drafts the notice for a person to review.",
              ["Every session on the bad build, found", "Each one ruled out is explained", "Notice drafted, never sent by the app"],
              "05", "06", mark="554")
    highlight("highlight-3-triage.png", "TRIAGE AND AUTOPILOT", "One queue. Worst first. On Autopilot.",
              "Leads see every reported bug ranked by a fixed rule, the one thing to do next, and deadlines with locked guardrails.",
              ["Do this next, picked from live data", "SLA deadlines and an audit log", "Dashboard gadget and weekly report"],
              "08", "11", mark="Autopilot")
    hero()
    gallery("gallery-4-map.png", "See exactly what a fix reaches", "04")
    gallery("gallery-5-radar.png", "Risk, scored by a rule: no AI guessing", "07", 1100)
    gallery("gallery-6-pipeline.png", "Where your release is stuck, and what to clear first", "10")
    gallery("gallery-7-guardrails.png", "Guardrails no setting can turn off", "12")
    gallery("gallery-8-setup.png", "Set up in 4 steps", "13")
    print("\n".join(sorted(p.name for p in OUT.iterdir())))
