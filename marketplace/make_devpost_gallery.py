"""Devpost gallery: 5 images, 1500x1000 (3:2), one idea each, real screenshots. Run: python marketplace/make_devpost_gallery.py"""
from pathlib import Path
from PIL import Image, ImageDraw
import make_listing_v2 as L  # background, card, wrap, brand, fonts, colours, shot()

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "marketplace" / "images" / "devpost"
OUT.mkdir(parents=True, exist_ok=True)
RX = ROOT.parent / "video" / "assets" / "shots" / "rx"
W, H = 1500, 1000


def img(p, crop=None):
    im = Image.open(p).convert("RGB")
    return im.crop(crop) if crop else im


def header(d, im, num, kicker, title, mark=None, sub=None):
    L.brand(im, 70, 50, 40)
    d.text((W - 70, 70), f"{num}/6", font=L.font(L.SEMI, 24), fill=(98, 111, 134), anchor="rm")
    kf = L.font(L.BOLD, 22); kw = d.textlength(kicker, font=kf)
    d.rounded_rectangle([70, 130, 70 + kw + 32, 170], 20, fill=(233, 242, 255))
    d.text((86, 150), kicker, font=kf, fill=L.BLUE, anchor="lm")
    tf = L.font(L.BOLD, 56); y = 190
    for line in L.wrap(d, title, tf, W - 140):
        if mark and mark in line:
            mx = 70 + d.textlength(line[: line.index(mark)], font=tf)
            d.rounded_rectangle([mx - 4, y + 46, mx + d.textlength(mark, font=tf) + 4, y + 66], 6, fill=L.MINT)
        d.text((70, y), line, font=tf, fill=L.INK); y += 66
    if sub:
        d.text((70, y + 6), sub, font=L.font(L.REG, 26), fill=L.SUB); y += 44
    return y + 20


def duo(im, y, main, second, mw=1000, sw=560):
    """A large main screenshot with a second one overlapping at the lower right."""
    mh = L.card(im, main, (70, y + 10, mw))
    sh_h = int(second.height * sw / second.width)
    sy = min(y + 10 + mh - sh_h // 2, 880 - sh_h)
    L.card(im, second, (W - 70 - sw, max(y + 60, sy), sw), chrome=False)


def footer(d, text):
    d.rounded_rectangle([70, H - 92, W - 70, H - 36], 14, fill=(11, 31, 75))
    d.text((W // 2, H - 64), text, font=L.font(L.SEMI, 24), fill=(255, 255, 255), anchor="mm")


def stat(d, x, y, big, small, colour=L.INK):
    d.text((x, y), big, font=L.font(L.BOLD, 64), fill=colour)
    d.text((x, y + 78), small, font=L.font(L.REG, 22), fill=L.SUB)


# 1 · the problem and the promise
im = L.background(W, H); d = ImageDraw.Draw(im)
y = header(d, im, 1, "THE PROBLEM", "554 patients saw a wrong dose. 1 reported it.", mark="554",
           sub="Our rebuild of a friend's real bug (simulated sessions). The AI fix passed its test and changed 3 other screens.")
duo(im, y, L.shot("01"), L.shot("05"), 940, 600)
footer(d, "ShakeFix for Jira: gate every AI fix to the broken screen, and find everyone who silently hit the bug")
im.save(OUT / "1-problem.png", optimize=True)

# 2 · the gate + blast radius
im = L.background(W, H); d = ImageDraw.Draw(im)
y = header(d, im, 2, "THE GATE", "Every AI fix checked file by file: ALLOW, HOLD or BLOCK", mark="HOLD")
duo(im, y, L.shot("04"), L.shot("03"), 1000, 560)
footer(d, "A readable rule decides, not an AI. HOLD = a person approves. The map shows every screen a fix would reach.")
im.save(OUT / "2-gate.png", optimize=True)

# 3 · safety for the AI-coding era: four real screens from the live Jira site (13 Dec)
EV = ROOT / "evidence" / "ai-safety-13dec"
im = L.background(W, H); d = ImageDraw.Draw(im)
y = header(d, im, 3, "SAFETY FOR THE AI-CODING ERA", "Built for fixes an AI wrote", mark="AI wrote")
tiles = [
    ("r04-agent-rules-block.jpg", (80, 318, 720, 486), "The agent rewrote its own rules, hiding 2 characters: BLOCK"),
    ("fix-collision.jpg", (78, 170, 720, 330), "Two AI fixes, two bugs, one shared function: both HOLD"),
    ("read-back-refused.jpg", (40, 160, 740, 425), "The notice closes only when a person reads back 554 and 2.5 mg"),
    ("only-one-owner.jpg", (40, 372, 740, 539), "Only one person can review this code: name a backup now"),
]
cw, gap = 655, 50
for i, (f, box, cap) in enumerate(tiles):
    col, row = i % 2, i // 2
    x = 70 + col * (cw + gap)
    ty = y + 4 + row * 300
    shot = img(EV / f, box)
    th = 205  # every tile the same height, the screen scaled to fit inside it
    k = min(cw / shot.width, th / shot.height)
    sh = shot.resize((int(shot.width * k), int(shot.height * k)))
    tile = Image.new("RGB", (cw, th), (255, 255, 255))
    tile.paste(sh, ((cw - sh.width) // 2, (th - sh.height) // 2))
    L.card(im, tile, (x, ty, cw), chrome=False)
    d.text((x, ty + th + 18), cap, font=L.font(L.SEMI, 21), fill=L.INK)
footer(d, "Live on Jira. Each rule is a Cypher query on your code graph; a person makes every call that matters.")
im.save(OUT / "3-ai-safety.png", optimize=True)

# 3 · silent victims
im = L.background(W, H); d = ImageDraw.Draw(im)
y = header(d, im, 4, "SILENT VICTIMS", "Find everyone who saw the bug, and tell them", mark="everyone")
duo(im, y, L.shot("05"), L.shot("06"), 900, 620)
footer(d, "Every session on the bad build, confirmed by replay. The notice is drafted for a person, never sent by the app.")
im.save(OUT / "4-victims.png", optimize=True)

# 4 · for leads: triage + autopilot
im = L.background(W, H); d = ImageDraw.Draw(im)
y = header(d, im, 5, "FOR LEADS", "One queue. Worst first. On Autopilot.", mark="Autopilot")
duo(im, y, L.shot("08"), L.shot("11"), 1000, 600)
footer(d, "Triage ranks every bug by a fixed rule and names the one thing to do next. Autopilot adds SLAs, guardrails, an audit log.")
im.save(OUT / "5-leads.png", optimize=True)

# 5 · everywhere + proof
im = L.background(W, H); d = ImageDraw.Draw(im)
y = header(d, im, 6, "EVERYWHERE, AND PROVEN", "Works where fixes happen. Proven by tests.", mark="Proven")
tx, ty, tw, th = 70, y + 10, 640, 270
d.rounded_rectangle([tx, ty, tx + tw, ty + th], 16, fill=(16, 18, 20))
mono = L.font("C:/Windows/Fonts/consola.ttf", 19)
rows = [((150, 150, 150), '$ claude "Fix Jira bug KAN-1"'), ((255, 176, 32), "● shakefix · get-fix-scope(KAN-1)"),
        ((150, 150, 150), "  7 allowed files · ProductPrice.tsx HOLD"), ((230, 230, 230), "● Edit CartItem.tsx · new regression test"),
        ((255, 176, 32), "● shakefix · check-patch(KAN-1, diff)"), ((61, 220, 151), '  ALLOW · "You may open the pull request."')]
for i, (c, t) in enumerate(rows):
    d.text((tx + 26, ty + 24 + i * 38), t, font=mono, fill=c)
d.text((tx, ty + th + 10), "MCP · a real Claude Code run (10 Dec) · also in Rovo chat", font=L.font(L.SEMI, 20), fill=L.SUB)
py = ty + th + 60
d.text((70, py), "Proof anyone can rerun", font=L.font(L.BOLD, 30), fill=L.INK)
for i, t in enumerate(["npm run proof · 23 checks, no login", "npm run smoke · 41 checks", "24 real AI-agent PRs backtested, misses published", "No outbound calls. No AI decides."]):
    d.ellipse([70, py + 58 + i * 42, 86, py + 74 + i * 42], fill=L.MINT)
    d.text((100, py + 52 + i * 42), t, font=L.font(L.REG, 25), fill=L.INK)
who = img(RX / "r11_who.jpg", (30, 160, 970, 460))
L.card(im, who, (740, y + 10, 690), chrome=False)
d.text((740, y + 250), "Teamwork Graph · who can act on it now", font=L.font(L.SEMI, 20), fill=L.SUB)
bb = img(ROOT / "evidence" / "bitbucket-pr-12dec" / "1-block.jpg", (260, 200, 660, 520))
L.card(im, bb, (740, y + 300, 300), chrome=False)
d.text((740, y + 555), "Bitbucket merge check", font=L.font(L.SEMI, 20), fill=L.SUB)
stat(d, 1080, y + 300, "12/12", "test patches judged right")
stat(d, 1080, y + 440, "0", "false alarms (log search: 805)", (12, 140, 80))
footer(d, "spacenos-cto.github.io/shakefix-jira · github.com/spacenos-cto/shakefix-jira")
im.save(OUT / "6-everywhere-proof.png", optimize=True)
print("\n".join(sorted(p.name for p in OUT.iterdir())))
