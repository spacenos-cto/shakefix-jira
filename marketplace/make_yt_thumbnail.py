"""YouTube thumbnail 1280x720: big readable hook, one real screenshot. Run: python marketplace/make_yt_thumbnail.py"""
from PIL import Image, ImageDraw, ImageFilter
import make_listing_v2 as L

W, H = 1280, 720
OUT = L.ROOT / "marketplace" / "images" / "youtube-thumbnail-1280x720.png"

im = Image.new("RGB", (W, H), (9, 20, 52))
d = ImageDraw.Draw(im)
for y in range(H):  # deep navy gradient
    t = y / H
    d.line([(0, y), (W, y)], fill=(int(9 + 8 * t), int(20 + 14 * t), int(52 + 40 * t)))
for x in range(20, W, 34):  # dot grid
    for y in range(20, H, 34):
        d.ellipse([x, y, x + 2, y + 2], fill=(40, 58, 100))
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
ImageDraw.Draw(glow).ellipse([700, 80, 1300, 680], fill=(61, 220, 151, 70))
im.paste(glow.filter(ImageFilter.GaussianBlur(120)), (0, 0), glow.filter(ImageFilter.GaussianBlur(120)))
d = ImageDraw.Draw(im)

# screenshot card on the right, slightly rotated
sh = L.shot("05")
sw = 600
sh = sh.resize((sw, int(sh.height * sw / sh.width)))
card = Image.new("RGBA", (sw + 16, sh.height + 16), (255, 255, 255, 255))
card.paste(sh, (8, 8))
card = card.rotate(-4, expand=True, resample=Image.BICUBIC)
shadow = Image.new("RGBA", card.size, (0, 0, 0, 0))
shadow.paste((0, 0, 0, 150), mask=card.split()[3])
shadow = shadow.filter(ImageFilter.GaussianBlur(18))
cx, cy = 690, 150
im.paste(shadow, (cx + 14, cy + 22), shadow)
im.paste(card, (cx, cy), card)
d = ImageDraw.Draw(im)

# hook text
big = L.font(L.BOLD, 150)
d.text((60, 70), "554", font=big, fill=(61, 220, 151))
d.text((60, 225), "SAW IT.", font=L.font(L.BOLD, 96), fill=(255, 255, 255))
d.text((60, 335), "1 SAID IT.", font=L.font(L.BOLD, 96), fill=(255, 92, 92))
d.text((64, 470), "A wrong medicine dose, and", font=L.font(L.SEMI, 34), fill=(205, 216, 236))
d.text((64, 512), "the AI fix that broke 3 more screens", font=L.font(L.SEMI, 34), fill=(205, 216, 236))

# brand strip
logo = L.LOGO.resize((64, 64))
im.paste(logo, (60, 606), logo)
d.text((140, 638), "ShakeFix for Jira", font=L.font(L.BOLD, 38), fill=(255, 255, 255), anchor="lm")
tag = "Codegeist 2026"
tf = L.font(L.SEMI, 26); tw = d.textlength(tag, font=tf)
d.rounded_rectangle([W - 60 - tw - 36, 614, W - 60, 662], 24, fill=(38, 132, 255))
d.text((W - 60 - tw / 2 - 18, 638), tag, font=tf, fill=(255, 255, 255), anchor="mm")

im.save(OUT, optimize=True)
print(OUT, OUT.stat().st_size // 1024, "KB")
