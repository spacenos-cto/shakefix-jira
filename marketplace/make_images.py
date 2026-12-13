"""Marketplace highlight images (1840x900) and Devpost gallery slides from the live Jira screenshots.
Run: python marketplace/make_images.py   (writes marketplace/images/*.png)"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
SHOTS = ROOT.parent / "evidence" / "feature-tour-13dec"
OUT = ROOT / "images"
OUT.mkdir(exist_ok=True)
F = "C:/Windows/Fonts/"
bold, semi, reg = (lambda s: ImageFont.truetype(F + "segoeuib.ttf", s)), (lambda s: ImageFont.truetype(F + "seguisb.ttf", s)), (lambda s: ImageFont.truetype(F + "segoeui.ttf", s))
INK, MUTED, BLUE, BG = (23, 43, 77), (68, 84, 111), (12, 102, 228), (247, 248, 249)
W, H = 1840, 900


def wrap(d, text, font, width):
    words, lines, line = text.split(), [], ""
    for w in words:
        t = (line + " " + w).strip()
        if d.textlength(t, font=font) > width and line:
            lines.append(line); line = w
        else:
            line = t
    return lines + [line]


def slide(name, kicker, title, body, shots, crops):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 10], fill=BLUE)
    x, y, tw = 80, 110, 560
    d.text((x, y), kicker.upper(), font=semi(24), fill=BLUE); y += 52
    for ln in wrap(d, title, bold(52), tw):
        d.text((x, y), ln, font=bold(52), fill=INK); y += 64
    y += 18
    for ln in wrap(d, body, reg(26), tw):
        d.text((x, y), ln, font=reg(26), fill=MUTED); y += 38
    d.text((x, H - 80), "ShakeFix for Jira", font=semi(24), fill=INK)
    # screenshots on the right, stacked, with a soft shadow and rounded corners
    area_x, area_w = 700, W - 700 - 60
    n = len(shots)
    gap = 24
    each_h = (H - 120 - gap * (n - 1)) // n
    yy = 60
    for s, c in zip(shots, crops):
        im = Image.open(SHOTS / s).convert("RGB")
        if c: im = im.crop(c)
        r = min(area_w / im.width, each_h / im.height)
        im = im.resize((int(im.width * r), int(im.height * r)), Image.LANCZOS)
        px = area_x + (area_w - im.width) // 2
        sh = Image.new("RGBA", (im.width + 40, im.height + 40), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([20, 24, im.width + 20, im.height + 24], 18, fill=(9, 30, 66, 60))
        img.paste(sh.filter(ImageFilter.GaussianBlur(10)), (px - 20, yy - 20), sh.filter(ImageFilter.GaussianBlur(10)))
        mask = Image.new("L", im.size, 0); ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.width - 1, im.height - 1], 14, fill=255)
        img.paste(im, (px, yy), mask)
        ImageDraw.Draw(img).rounded_rectangle([px, yy, px + im.width - 1, yy + im.height - 1], 14, outline=(220, 223, 228), width=2)
        yy += im.height + gap
    img.save(OUT / f"{name}.png", optimize=True)
    print(name)


# crops are (left, top, right, bottom) on the 1242x599 screenshots
slide("highlight-1-gate", "Gate every AI fix", "Fixes may touch only the screen the user saw",
      "File by file: ALLOW on the path, HOLD when shared with other screens (a person approves), BLOCK off the path. The blast radius map shows why.",
      ["3-gate-rule-cards.jpg", "2-blast-radius-map.jpg"], [(30, 370, 760, 599), (40, 140, 1190, 420)])
slide("highlight-2-victims", "Silent victims", "Find everyone who hit the bug and never said so",
      "Every session on a bad build that drew the broken code, every other session accounted for. Draft notices for a person to review, and a list of who never came back.",
      ["12-victim-charts.jpg", "5-win-them-back.jpg"], [(30, 150, 430, 599), (30, 150, 760, 520)])
slide("highlight-3-triage", "Triage, Autopilot, reports", "Every reported bug, worst first, with guardrails",
      "Ranked by a fixed rule, a release pipeline that names the bottleneck, a risk radar per bug, SLA deadlines and an audit log of every action.",
      ["9-triage-charts.jpg", "10-release-pipeline.jpg"], [(30, 70, 930, 350), (40, 70, 1190, 320)])
slide("gallery-4-autopilot", "Autopilot", "Policies, locked guardrails and an audit trail",
      "ShakeFix does the safe steps on its own. A HOLD is never auto-approved and nothing is ever sent to your users by the app.",
      ["13-autopilot.jpg"], [(20, 60, 1300, 600)])
slide("gallery-5-lifecycle", "Every bug, at a glance", "Risk radar and lifecycle on each issue",
      "Six fixed risk axes with the raw numbers, and where the bug stands: reported, scoped, gated, people found, told, won back.",
      ["11-risk-radar-lifecycle.jpg"], [(40, 160, 760, 500)])
slide("gallery-6-widget", "Report from the screen", "Two lines in your web app",
      "Users shake, press Ctrl+Shift+K or tap Report a problem. Jira gets the page, the components, the build and an optional screenshot.",
      ["8-shake-widget-setup.jpg", "7-weekly-report.jpg"], [(40, 300, 1190, 560), (30, 60, 760, 560)])
