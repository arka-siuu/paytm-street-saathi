"""Render the 60s Paytm Street Saathi explainer frames with PIL and encode with ffmpeg."""
import json, math, os, sys, subprocess
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1920, 1080
TL = json.load(open("timeline.json"))
FPS = TL["fps"]
TOTAL = TL["total"]
EV = {e["key"]: e for e in TL["events"]}
M = TL["marks"]

BLUE = (0, 186, 242); NAVY = (0, 46, 110); YELLOW = (255, 210, 63); TOMATO = (233, 79, 55)
LEAF = (59, 178, 115); PAPER = (255, 248, 231); INK = (43, 43, 43); WHITE = (255, 255, 255)
GREY = (120, 120, 120); PINK = (255, 170, 190); SKIN_L = (190, 125, 80); SKIN_R = (170, 110, 70)
NOTE_Y = (255, 236, 130); NOTE_B = (180, 228, 250); NOTE_P = (255, 200, 215); NOTE_G = (190, 235, 190)
NOTE_O = (255, 210, 160)

# ---------------- fonts ----------------
NOTO = "/usr/share/fonts/google-noto-vf/NotoSans[wght].ttf"
KN = "/usr/share/fonts/google-noto-vf/NotoSansKannada[wght].ttf"
HI = "/usr/share/fonts/google-noto-vf/NotoSansDevanagari[wght].ttf"
HAND = "/usr/share/fonts/aajohan-comfortaa-fonts/Comfortaa-Bold.otf"

@lru_cache(None)
def F(size, weight="Bold", path=NOTO):
    f = ImageFont.truetype(path, size)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f

def HF(size):
    return ImageFont.truetype(HAND, size) if False else F(size, "Bold")

# ---------------- math ----------------
def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))

def prog(t, a, b):
    return clamp((t - a) / (b - a)) if b > a else float(t >= a)

def eo(x):  # ease out cubic
    return 1 - (1 - x) ** 3

def eio(x):
    return 3 * x * x - 2 * x * x * x

def back(x):
    c1, c3 = 1.9, 2.9
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2 if x > 0 else 0.0

def lerp(a, b, x):
    return a + (b - a) * x

def mix(c1, c2, x):
    return tuple(int(lerp(a, b, x)) for a, b in zip(c1, c2))

# ---------------- text ----------------
def text(d, xy, s, font, fill=INK, anchor="mm", **kw):
    d.text(xy, s, font=font, fill=fill, anchor=anchor, **kw)

def wrap(s, font, maxw):
    words, lines, cur = s.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if font.getlength(trial) <= maxw or not cur:
            cur = trial
        else:
            lines.append(cur); cur = w
    if cur:
        lines.append(cur)
    return lines

def text_block(d, cx, cy, s, font, fill=INK, maxw=600, lh=1.25):
    lines = wrap(s, font, maxw)
    h = font.size * lh
    y0 = cy - h * (len(lines) - 1) / 2
    for i, ln in enumerate(lines):
        text(d, (cx, y0 + i * h), ln, font, fill)

# ---------------- paste helpers ----------------
def paste(canvas, img, cx, cy, scale=1.0, alpha=1.0, rot=0.0):
    if scale <= 0.01 or alpha <= 0.01:
        return
    if rot:
        img = img.rotate(rot, resample=Image.BICUBIC, expand=True)
    if abs(scale - 1) > 0.005:
        img = img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))), Image.BICUBIC)
    if alpha < 0.999:
        a = img.getchannel("A").point(lambda v: int(v * alpha))
        img = img.copy(); img.putalpha(a)
    canvas.paste(img, (int(cx - img.width / 2), int(cy - img.height / 2)), img)

def shadowed(img, off=10, blur=10, op=90):
    pad = blur * 3 + off
    out = Image.new("RGBA", (img.width + pad * 2, img.height + pad * 2), (0, 0, 0, 0))
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sh.putalpha(img.getchannel("A").point(lambda v: v * op // 255))
    out.paste(sh, (pad + off // 2, pad + off), sh)
    out = out.filter(ImageFilter.GaussianBlur(blur))
    out.paste(img, (pad, pad), img)
    return out

# ---------------- icons ----------------
def icon(d, kind, cx, cy, s=1.0):
    ow = max(2, int(4 * s))
    if kind == "potato":
        d.ellipse((cx - 46 * s, cy - 32 * s, cx + 46 * s, cy + 32 * s), fill=(196, 150, 90), outline=INK, width=ow)
        for dx, dy in [(-18, -8), (10, 10), (22, -12), (-4, 14)]:
            d.ellipse((cx + dx * s - 4 * s, cy + dy * s - 4 * s, cx + dx * s + 4 * s, cy + dy * s + 4 * s), fill=(140, 100, 55))
    elif kind == "banana":
        bb = (cx - 60 * s, cy - 90 * s, cx + 60 * s, cy + 40 * s)
        d.arc(bb, 25, 155, fill=INK, width=int(34 * s))
        d.arc((bb[0] + 4 * s, bb[1] + 4 * s, bb[2] - 4 * s, bb[3] - 4 * s), 28, 152, fill=YELLOW, width=int(24 * s))
        d.ellipse((cx - 58 * s, cy - 18 * s, cx - 46 * s, cy - 6 * s), fill=(90, 70, 30))
    elif kind == "cash":
        d.rounded_rectangle((cx - 60 * s, cy - 34 * s, cx + 60 * s, cy + 34 * s), 8 * s, fill=(130, 200, 140), outline=INK, width=ow)
        d.rounded_rectangle((cx - 48 * s, cy - 23 * s, cx + 48 * s, cy + 23 * s), 6 * s, outline=(60, 130, 80), width=max(2, int(3 * s)))
        text(d, (cx, cy), "₹", F(int(36 * s)), (40, 100, 60))
    elif kind == "coin":
        d.ellipse((cx - 30 * s, cy - 30 * s, cx + 30 * s, cy + 30 * s), fill=YELLOW, outline=INK, width=ow)
        text(d, (cx, cy + 1), "₹", F(int(32 * s)), (150, 110, 0))
    elif kind == "oil":
        d.rounded_rectangle((cx - 12 * s, cy - 70 * s, cx + 12 * s, cy - 40 * s), 4 * s, fill=TOMATO, outline=INK, width=ow)
        d.rounded_rectangle((cx - 34 * s, cy - 45 * s, cx + 34 * s, cy + 55 * s), 14 * s, fill=(245, 190, 60), outline=INK, width=ow)
        d.rounded_rectangle((cx - 24 * s, cy - 10 * s, cx + 24 * s, cy + 25 * s), 6 * s, fill=WHITE)
        d.ellipse((cx - 8 * s, cy - 2 * s, cx + 8 * s, cy + 18 * s), fill=(245, 190, 60))
    elif kind == "gas":
        d.rounded_rectangle((cx - 14 * s, cy - 72 * s, cx + 14 * s, cy - 50 * s), 4 * s, fill=GREY, outline=INK, width=ow)
        d.rounded_rectangle((cx - 40 * s, cy - 55 * s, cx + 40 * s, cy + 60 * s), 26 * s, fill=TOMATO, outline=INK, width=ow)
        d.line((cx - 40 * s, cy - 5 * s, cx + 40 * s, cy - 5 * s), fill=INK, width=ow)
    elif kind == "veg":
        for dx, col in [(-30, LEAF), (0, TOMATO), (30, (120, 190, 60)), (-15, TOMATO), (15, LEAF)]:
            yy = cy - 30 * s if abs(dx) != 15 else cy - 52 * s
            d.ellipse((cx + dx * s - 20 * s, yy - 20 * s, cx + dx * s + 20 * s, yy + 20 * s), fill=col, outline=INK, width=max(2, int(3 * s)))
        d.rectangle((cx - 60 * s, cy - 25 * s, cx + 60 * s, cy + 40 * s), fill=(190, 130, 70), outline=INK, width=ow)
        d.line((cx - 60 * s, cy + 8 * s, cx + 60 * s, cy + 8 * s), fill=INK, width=max(2, int(3 * s)))
    elif kind == "milk":
        d.polygon([(cx - 36 * s, cy - 40 * s), (cx + 36 * s, cy - 40 * s), (cx + 40 * s, cy + 55 * s), (cx - 40 * s, cy + 55 * s)],
                  fill=WHITE, outline=INK, width=ow)
        d.polygon([(cx - 36 * s, cy - 40 * s), (cx, cy - 65 * s), (cx + 36 * s, cy - 40 * s)], fill=BLUE, outline=INK, width=ow)
        d.rectangle((cx - 38 * s, cy + 5 * s, cx + 38 * s, cy + 25 * s), fill=BLUE)
    elif kind == "note":
        d.rectangle((cx - 40 * s, cy - 50 * s, cx + 40 * s, cy + 50 * s), fill=WHITE, outline=INK, width=ow)
        for k in range(4):
            yy = cy - 28 * s + k * 18 * s
            d.line((cx - 26 * s, yy, cx + 26 * s - (k % 2) * 16 * s, yy), fill=(120, 120, 200), width=max(2, int(4 * s)))
    elif kind == "mic":
        d.rounded_rectangle((cx - 20 * s, cy - 50 * s, cx + 20 * s, cy + 15 * s), 20 * s, fill=WHITE)
        d.arc((cx - 34 * s, cy - 30 * s, cx + 34 * s, cy + 32 * s), 0, 180, fill=WHITE, width=max(3, int(7 * s)))
        d.line((cx, cy + 32 * s, cx, cy + 50 * s), fill=WHITE, width=max(3, int(7 * s)))
        d.line((cx - 18 * s, cy + 50 * s, cx + 18 * s, cy + 50 * s), fill=WHITE, width=max(3, int(7 * s)))
    elif kind == "folder":
        d.polygon([(cx - 60 * s, cy - 40 * s), (cx - 20 * s, cy - 40 * s), (cx - 10 * s, cy - 28 * s), (cx + 60 * s, cy - 28 * s),
                   (cx + 60 * s, cy + 45 * s), (cx - 60 * s, cy + 45 * s)], fill=(240, 200, 110), outline=INK, width=ow)
    elif kind == "lender":
        d.polygon([(cx - 70 * s, cy - 30 * s), (cx, cy - 70 * s), (cx + 70 * s, cy - 30 * s)], fill=(200, 215, 210), outline=INK, width=ow)
        for k in range(4):
            x = cx - 48 * s + k * 32 * s
            d.rectangle((x - 8 * s, cy - 25 * s, x + 8 * s, cy + 40 * s), fill=WHITE, outline=INK, width=max(2, int(3 * s)))
        d.rectangle((cx - 72 * s, cy + 40 * s, cx + 72 * s, cy + 56 * s), fill=(200, 215, 210), outline=INK, width=ow)
    elif kind == "check":
        d.line([(cx - 24 * s, cy), (cx - 6 * s, cy + 18 * s), (cx + 26 * s, cy - 20 * s)], fill=WHITE, width=max(4, int(10 * s)), joint="curve")
    elif kind == "shield":
        pts = [(cx, cy - 80 * s), (cx + 68 * s, cy - 52 * s), (cx + 60 * s, cy + 20 * s), (cx, cy + 82 * s), (cx - 60 * s, cy + 20 * s), (cx - 68 * s, cy - 52 * s)]
        d.polygon(pts, fill=LEAF, outline=INK, width=max(3, int(6 * s)))
        icon(d, "check", cx, cy - 2 * s, 1.6 * s)

@lru_cache(None)
def icon_img(kind, s=1.0):
    im = Image.new("RGBA", (int(220 * s), int(220 * s)), (0, 0, 0, 0))
    icon(ImageDraw.Draw(im), kind, im.width / 2, im.height / 2, s)
    return im.crop(im.getbbox())

# ---------------- sticky notes ----------------
@lru_cache(None)
def sticky(label, w, h, color, size=40, ico=None, ico_s=0.8, sub=None, tape=True, cross=False):
    im = Image.new("RGBA", (w, h + 30), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.polygon([(0, 18), (w, 18), (w, h + 12), (w - 24, h + 26), (0, h + 26)], fill=color)
    d.polygon([(w, h + 12), (w - 24, h + 26), (w - 26, h + 10)], fill=mix(color, INK, 0.25))
    if tape:
        d.rectangle((w / 2 - 50, 6, w / 2 + 50, 34), fill=(255, 255, 255, 150))
    cy = 18 + (h + 8) / 2
    if ico:
        ii = icon_img(ico, ico_s)
        top = cy - (ii.height + (size * 1.4 if label else 0)) / 2
        im.paste(ii, (int(w / 2 - ii.width / 2), int(top)), ii)
        if label:
            text_block(d, w / 2, top + ii.height + size * 0.85, label, F(size), INK, w - 30)
    else:
        if sub:
            text_block(d, w / 2, cy - size * 0.55, label, F(size), INK, w - 30)
            text_block(d, w / 2, cy + size * 0.75, sub, F(int(size * 0.62), "SemiBold"), (80, 80, 80), w - 30)
        else:
            text_block(d, w / 2, cy, label, F(size), INK, w - 36)
    if cross:
        d.line((w / 2 - 70, 45, w / 2 + 70, h - 75), fill=TOMATO + (210,), width=8)
        d.line((w / 2 + 70, 45, w / 2 - 70, h - 75), fill=TOMATO + (210,), width=8)
    return shadowed(im, 8, 8, 70)

# ---------------- characters ----------------
def limb(d, pts, col, w):
    d.line(pts, fill=INK, width=int(w + 8), joint="curve")
    for p in pts:
        r = (w + 8) / 2
        d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=INK)
    d.line(pts, fill=col, width=int(w), joint="curve")
    for p in pts[1:-1]:
        r = w / 2
        d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=col)

def vendor(d, who, cx, by, s, t, talk=0.0, mood="happy", arms="down", phase=0.0):
    """Half-body vendor standing behind a counter. by = counter top line."""
    ow = max(3, int(5 * s))
    bob = math.sin(t * 2.2 + phase) * 4 * s + (talk * 5 * s)
    hy = by - 330 * s + bob
    skin = SKIN_L if who == "L" else SKIN_R
    body = TOMATO if who == "L" else (40, 110, 200)
    sleeve = body
    # arms behind torso when down
    shL = (cx - 95 * s, by - 225 * s + bob)
    shR = (cx + 95 * s, by - 225 * s + bob)
    wave = math.sin(t * 9) * 18 * s
    if arms == "cheer":
        aL = [shL, (cx - 175 * s, by - 330 * s), (cx - 190 * s + wave * 0.3, by - 450 * s + wave)]
        aR = [shR, (cx + 175 * s, by - 330 * s), (cx + 190 * s - wave * 0.3, by - 450 * s - wave)]
    elif arms == "call":
        aL = [shL, (cx - 150 * s, by - 120 * s), (cx - 120 * s, by - 20 * s)]
        aR = [shR, (cx + 160 * s, by - 260 * s), (cx + 75 * s, hy + 40 * s)]
    elif arms == "head":
        aL = [shL, (cx - 150 * s, by - 120 * s), (cx - 120 * s, by - 20 * s)]
        aR = [shR, (cx + 170 * s, by - 330 * s), (cx + 70 * s + wave * 0.2, hy - 70 * s)]
    elif arms == "point":
        aL = [shL, (cx - 150 * s, by - 120 * s), (cx - 120 * s, by - 20 * s)]
        aR = [shR, (cx + 200 * s, by - 250 * s), (cx + 300 * s, by - 300 * s)]
    else:
        aL = [shL, (cx - 150 * s, by - 120 * s), (cx - 120 * s, by - 20 * s)]
        aR = [shR, (cx + 150 * s, by - 120 * s), (cx + 120 * s, by - 20 * s)]
    # torso
    d.rounded_rectangle((cx - 115 * s, by - 255 * s + bob, cx + 115 * s, by + 60 * s), int(60 * s), fill=body, outline=INK, width=ow)
    if who == "L":
        d.polygon([(cx - 60 * s, by - 250 * s + bob), (cx - 20 * s, by - 250 * s + bob), (cx + 110 * s, by - 60 * s), (cx + 110 * s, by - 10 * s)],
                  fill=YELLOW, outline=INK)
        d.rounded_rectangle((cx - 70 * s, by - 150 * s + bob, cx + 70 * s, by + 60 * s), int(20 * s), fill=LEAF, outline=INK, width=ow)
        d.line((cx - 70 * s, by - 150 * s + bob, cx - 105 * s, by - 245 * s + bob), fill=LEAF, width=int(10 * s))
        d.line((cx + 70 * s, by - 150 * s + bob, cx + 105 * s, by - 245 * s + bob), fill=LEAF, width=int(10 * s))
    else:
        d.line((cx, by - 245 * s + bob, cx, by - 100 * s), fill=(20, 70, 150), width=int(6 * s))
        for k in range(3):
            yy = by - 215 * s + k * 40 * s + bob
            d.ellipse((cx - 7 * s, yy - 7 * s, cx + 7 * s, yy + 7 * s), fill=WHITE, outline=INK)
        d.polygon([(cx - 115 * s, by - 200 * s + bob), (cx - 70 * s, by - 250 * s + bob), (cx + 60 * s, by + 20 * s), (cx + 10 * s, by + 40 * s)],
                  fill=(255, 150, 60), outline=INK)
    # arms
    limb(d, aL, sleeve, 34 * s)
    limb(d, aR, sleeve, 34 * s)
    for a in (aL, aR):
        hx, hy2 = a[-1]
        d.ellipse((hx - 22 * s, hy2 - 22 * s, hx + 22 * s, hy2 + 22 * s), fill=skin, outline=INK, width=ow)
    # neck + head
    d.rectangle((cx - 26 * s, hy + 50 * s, cx + 26 * s, by - 240 * s + bob), fill=skin, outline=INK, width=ow)
    if who == "L":
        d.ellipse((cx + 50 * s, hy - 70 * s, cx + 120 * s, hy), fill=(30, 25, 25), outline=INK, width=ow)  # bun
        for k in range(5):
            a = -1.2 + k * 0.45
            jx, jy = cx + 85 * s + math.cos(a) * 38 * s, hy - 35 * s + math.sin(a) * 38 * s
            d.ellipse((jx - 9 * s, jy - 9 * s, jx + 9 * s, jy + 9 * s), fill=WHITE, outline=INK)
    r = 80 * s
    d.ellipse((cx - r, hy - r, cx + r, hy + r), fill=skin, outline=INK, width=ow)
    # ears
    for sx in (-1, 1):
        d.ellipse((cx + sx * r - 14 * s, hy - 14 * s, cx + sx * r + 14 * s, hy + 18 * s), fill=skin, outline=INK, width=max(2, ow - 2))
    if who == "L":
        d.chord((cx - r - 4 * s, hy - r - 6 * s, cx + r + 4 * s, hy + r * 0.7), 180, 360, fill=(30, 25, 25), outline=INK, width=ow)
        d.ellipse((cx - 7 * s, hy - 38 * s, cx + 7 * s, hy - 24 * s), fill=TOMATO)
        for sx in (-1, 1):
            d.ellipse((cx + sx * r - 8 * s, hy + 22 * s, cx + sx * r + 8 * s, hy + 38 * s), fill=YELLOW, outline=INK)
    else:
        d.chord((cx - r - 2 * s, hy - r - 10 * s, cx + r + 2 * s, hy + r * 0.45), 180, 360, fill=(40, 30, 25), outline=INK, width=ow)
    # eyebrows
    ey = hy - 2 * s
    for sx in (-1, 1):
        ex = cx + sx * 30 * s
        if mood in ("tired", "worried"):
            d.line((ex - 16 * s * sx, ey - 26 * s - (8 * s if mood == "worried" else 0), ex + 16 * s * sx, ey - 18 * s), fill=INK, width=int(6 * s))
        else:
            d.arc((ex - 18 * s, ey - 34 * s, ex + 18 * s, ey - 14 * s), 200, 340, fill=INK, width=int(6 * s))
    # eyes (blink)
    blink = ((t + phase * 1.3) % 3.4) < 0.12
    for sx in (-1, 1):
        ex = cx + sx * 30 * s
        if blink:
            d.line((ex - 10 * s, ey + 2 * s, ex + 10 * s, ey + 2 * s), fill=INK, width=int(5 * s))
        elif mood == "tired":
            d.chord((ex - 10 * s, ey - 8 * s, ex + 10 * s, ey + 14 * s), 0, 180, fill=INK)
        else:
            d.ellipse((ex - 9 * s, ey - 12 * s, ex + 9 * s, ey + 12 * s), fill=INK)
            d.ellipse((ex - 3 * s, ey - 8 * s, ex + 3 * s, ey - 2 * s), fill=WHITE)
    # cheeks
    if mood in ("happy", "cheer"):
        for sx in (-1, 1):
            d.ellipse((cx + sx * 50 * s - 14 * s, hy + 14 * s, cx + sx * 50 * s + 14 * s, hy + 30 * s), fill=PINK + (150,))
    # moustache
    my = hy + 34 * s
    if who == "R":
        d.chord((cx - 34 * s, my - 18 * s, cx + 34 * s, my + 8 * s), 180, 360, fill=(40, 30, 25))
    # mouth
    if talk > 0.08:
        mh = 6 * s + 26 * s * talk
        d.ellipse((cx - 18 * s, my - 2 * s, cx + 18 * s, my + mh), fill=(110, 30, 30), outline=INK, width=max(2, int(4 * s)))
        d.chord((cx - 11 * s, my + mh * 0.45, cx + 11 * s, my + mh), 180, 360, fill=(230, 110, 110))
    elif mood in ("tired", "worried"):
        d.arc((cx - 18 * s, my + 6 * s, cx + 18 * s, my + 26 * s), 200, 340, fill=INK, width=int(5 * s))
    else:
        d.arc((cx - 24 * s, my - 14 * s, cx + 24 * s, my + 16 * s), 20, 160, fill=INK, width=int(6 * s))

def saathi(d, cx, cy, s, t, talk=0.0):
    """Friendly blue-and-yellow sticky-note helper."""
    bob = math.sin(t * 3) * 6 * s
    cy += bob
    w = 150 * s
    d.polygon([(cx - w, cy - w + 16 * s), (cx + w, cy - w + 16 * s), (cx + w, cy + w - 30 * s), (cx + w - 34 * s, cy + w + 6 * s), (cx - w, cy + w + 6 * s)],
              fill=(0, 0, 0, 40))
    d.polygon([(cx - w, cy - w), (cx + w, cy - w), (cx + w, cy + w - 40 * s), (cx + w - 40 * s, cy + w), (cx - w, cy + w)], fill=BLUE, outline=INK, width=int(6 * s))
    d.polygon([(cx + w, cy + w - 40 * s), (cx + w - 40 * s, cy + w), (cx + w - 40 * s, cy + w - 40 * s)], fill=(0, 140, 190), outline=INK, width=int(4 * s))
    d.ellipse((cx - 95 * s, cy - 80 * s, cx + 95 * s, cy + 100 * s), fill=YELLOW, outline=INK, width=int(6 * s))
    blink = (t % 2.9) < 0.12
    for sx in (-1, 1):
        ex = cx + sx * 36 * s
        if blink:
            d.line((ex - 12 * s, cy - 10 * s, ex + 12 * s, cy - 10 * s), fill=INK, width=int(6 * s))
        else:
            d.ellipse((ex - 12 * s, cy - 26 * s, ex + 12 * s, cy + 4 * s), fill=INK)
            d.ellipse((ex - 4 * s, cy - 20 * s, ex + 3 * s, cy - 12 * s), fill=WHITE)
        d.ellipse((cx + sx * 62 * s - 14 * s, cy + 14 * s, cx + sx * 62 * s + 14 * s, cy + 32 * s), fill=PINK + (170,))
    if talk > 0.08:
        d.ellipse((cx - 22 * s, cy + 22 * s, cx + 22 * s, cy + 30 * s + 30 * s * talk), fill=(110, 30, 30), outline=INK, width=int(4 * s))
    else:
        d.arc((cx - 34 * s, cy - 4 * s, cx + 34 * s, cy + 50 * s), 20, 160, fill=INK, width=int(7 * s))
    # mic badge
    bx, by_ = cx + w - 10 * s, cy - w + 10 * s
    d.ellipse((bx - 42 * s, by_ - 42 * s, bx + 42 * s, by_ + 42 * s), fill=TOMATO, outline=INK, width=int(5 * s))
    icon(d, "mic", bx, by_ + 2 * s, 0.6 * s)

# ---------------- lip sync ----------------
def talk_amt(speaker, t):
    for e in TL["events"]:
        if e["speaker"] == speaker and e["start"] - 0.02 <= t <= e["end"] + 0.05:
            i = int((t - e["start"]) * FPS)
            env = e["env"]
            if 0 <= i < len(env):
                return env[i]
    return 0.0

# ---------------- backgrounds ----------------
rng = np.random.default_rng(3)

def paper_bg(c1, c2, grid=False):
    y = np.linspace(0, 1, H)[:, None, None]
    a = np.array(c1)[None, None, :] * (1 - y) + np.array(c2)[None, None, :] * y
    a = np.repeat(a, W, axis=1)
    a += rng.normal(0, 4, (H, W, 1))
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if grid:
        d = ImageDraw.Draw(im, "RGBA")
        for x in range(0, W, 60):
            d.line((x, 0, x, H), fill=(0, 60, 120, 18), width=2)
        for yy in range(0, H, 60):
            d.line((0, yy, W, yy), fill=(0, 60, 120, 18), width=2)
    return im

COUNTER_Y = 760

def market_bg():
    im = paper_bg((255, 214, 160), (255, 170, 120))
    d = ImageDraw.Draw(im, "RGBA")
    # distant buildings
    for i, (x, w, h, c) in enumerate([(0, 260, 420, (255, 190, 150)), (230, 220, 520, (250, 175, 140)), (430, 300, 380, (255, 200, 170)),
                                      (720, 240, 560, (245, 170, 135)), (940, 280, 430, (255, 195, 160)), (1200, 250, 500, (250, 180, 145)),
                                      (1430, 260, 400, (255, 200, 165)), (1670, 260, 540, (245, 175, 140))]):
        d.rectangle((x, 640 - h, x + w, 700), fill=c, outline=(200, 120, 90), width=3)
        for wx in range(x + 30, x + w - 30, 55):
            for wy in range(640 - h + 30, 600, 70):
                d.rectangle((wx, wy, wx + 26, wy + 36), fill=(255, 235, 170) if (wx + wy) % 3 else (230, 150, 120))
    # string lights
    for k in range(2):
        pts = []
        for x in range(-20, W + 40, 40):
            yy = 60 + k * 90 + 70 * math.sin(math.pi * ((x % 960) / 960))
            pts.append((x, yy))
        d.line(pts, fill=(80, 50, 40), width=3)
        for i, (x, yy) in enumerate(pts[::2]):
            col = [YELLOW, (255, 140, 60), (255, 240, 200)][i % 3]
            d.ellipse((x - 11, yy - 3, x + 11, yy + 19), fill=col + (255,), outline=(80, 50, 40))
    # stall frames + awnings
    for (x0, x1, c1, c2) in [(80, 880, TOMATO, WHITE), (1040, 1840, BLUE, YELLOW)]:
        d.rectangle((x0 + 20, 330, x0 + 40, COUNTER_Y), fill=(140, 90, 50), outline=INK, width=3)
        d.rectangle((x1 - 40, 330, x1 - 20, COUNTER_Y), fill=(140, 90, 50), outline=INK, width=3)
        d.rectangle((x0 + 40, 360, x1 - 40, COUNTER_Y), fill=(255, 235, 200, 200))
        n = 8
        sw = (x1 - x0) / n
        for i in range(n):
            d.polygon([(x0 + i * sw, 250), (x0 + (i + 1) * sw, 250), (x0 + (i + 1) * sw, 340), (x0 + (i + 0.5) * sw, 375), (x0 + i * sw, 340)],
                      fill=c1 if i % 2 == 0 else c2, outline=INK)
        d.rectangle((x0 - 10, 236, x1 + 10, 256), fill=mix(c1, INK, 0.2), outline=INK, width=3)
    return im

def market_fg():
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle((0, COUNTER_Y + 140, W, H), fill=(120, 110, 105))
    for (x0, x1) in [(60, 900), (1020, 1860)]:
        d.rectangle((x0, COUNTER_Y, x1, COUNTER_Y + 190), fill=(176, 116, 64), outline=INK, width=5)
        for k in range(1, 4):
            d.line((x0, COUNTER_Y + k * 48, x1, COUNTER_Y + k * 48), fill=(140, 90, 50), width=3)
    # produce piles
    for cx in (190, 1150):
        for i in range(7):
            icon(d, "potato", cx + (i % 4) * 70 + (i // 4) * 35, COUNTER_Y - 12 - (i // 4) * 40, 0.75)
    for cx in (760, 1720):
        for i in range(3):
            icon(d, "banana", cx + i * 30 - 30, COUNTER_Y - 10 - i * 6, 0.9)
    return im

def shutter_img():
    im = Image.new("RGBA", (W, 560), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for (x0, x1) in [(120, 840), (1080, 1800)]:
        d.rectangle((x0, 0, x1, 560), fill=(150, 158, 168), outline=INK, width=4)
        for yy in range(16, 560, 26):
            d.line((x0, yy, x1, yy), fill=(110, 118, 130), width=4)
        d.rectangle((x0 + (x1 - x0) / 2 - 40, 520, x0 + (x1 - x0) / 2 + 40, 545), fill=(90, 95, 105))
    return im

BG_MARKET = market_bg()
FG_MARKET = market_fg()
SHUTTER = shutter_img()
BG_BOARD = paper_bg((255, 246, 222), (250, 230, 200), grid=True)
BG_BLUE = paper_bg((232, 246, 255), (205, 234, 252), grid=True)
BG_CALM = paper_bg((240, 249, 255), (220, 238, 250), grid=True)

# ---------------- UI pieces ----------------
def card(d, box, fill=WHITE, r=28, outline=INK, w=5, shadow=True):
    x0, y0, x1, y1 = box
    if shadow:
        d.rounded_rectangle((x0 + 8, y0 + 12, x1 + 8, y1 + 12), r, fill=(0, 0, 0, 45))
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=w)

def phone(canvas, d, cx, cy, s=1.0, header="Street Saathi"):
    w, h = 380 * s, 720 * s
    box = (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
    d.rounded_rectangle((box[0] + 10, box[1] + 14, box[2] + 10, box[3] + 14), int(54 * s), fill=(0, 0, 0, 50))
    d.rounded_rectangle(box, int(54 * s), fill=(30, 34, 44), outline=INK, width=5)
    sc = (box[0] + 16 * s, box[1] + 16 * s, box[2] - 16 * s, box[3] - 16 * s)
    d.rounded_rectangle(sc, int(40 * s), fill=WHITE)
    d.rounded_rectangle((cx - 50 * s, sc[1] + 10 * s, cx + 50 * s, sc[1] + 30 * s), int(10 * s), fill=(30, 34, 44))
    # header
    d.rounded_rectangle((sc[0], sc[1], sc[2], sc[1] + 120 * s), int(40 * s), fill=NAVY)
    d.rectangle((sc[0], sc[1] + 70 * s, sc[2], sc[1] + 120 * s), fill=NAVY)
    text(d, (cx, sc[1] + 82 * s), header, F(int(34 * s)), WHITE)
    return sc

def subtitle(canvas, t):
    for e in TL["events"]:
        a0, a1 = e["start"] - 0.12, e["end"] + 0.35
        if a0 <= t <= a1:
            break
    else:
        return
    if e["key"] == "n8":
        return  # end card already shows the line
    al = min(prog(t, a0, a0 + 0.15), 1 - prog(t, a1 - 0.15, a1))
    if al <= 0:
        return
    lay = Image.new("RGBA", (W, 220), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    fe = F(40, "Bold")
    lines = wrap(e["sub"], fe, 1300)
    orig = e["orig"]
    fo = F(30, "Medium", KN if e["speaker"] == "Lakshmi" else HI)
    tw = max([fe.getlength(l) for l in lines] + ([fo.getlength(orig)] if orig else [0]))
    bw = tw + 90
    bh = 40 + len(lines) * 52 + (46 if orig else 0)
    x0 = (W - bw) / 2
    y1 = 205
    y0 = y1 - bh
    d.rounded_rectangle((x0, y0, x0 + bw, y1), 26, fill=(255, 255, 255, 238), outline=INK, width=4)
    col = {"Lakshmi": TOMATO, "Ramesh": (40, 110, 200), "Narrator": NAVY}[e["speaker"]]
    name = e["speaker"] + ("  ·  Kannada" if e["speaker"] == "Lakshmi" else "  ·  Hindi" if e["speaker"] == "Ramesh" else "")
    fn = F(24, "Bold")
    nw = fn.getlength(name) + 36
    d.rounded_rectangle((x0 + 30, y0 - 22, x0 + 30 + nw, y0 + 20), 20, fill=col, outline=INK, width=3)
    text(d, (x0 + 30 + nw / 2, y0 - 1), name, fn, WHITE)
    yy = y0 + 42
    if orig:
        text(d, (W / 2, yy), orig, fo, (95, 95, 95))
        yy += 46
    for ln in lines:
        text(d, (W / 2, yy + 4), ln, fe, INK)
        yy += 52
    paste(canvas, lay, W / 2, H - 120, 1.0, al)

# ---------------- scenes ----------------
def sc_market(t, end_mode=False):
    im = BG_MARKET.copy()
    d = ImageDraw.Draw(im, "RGBA")
    s2 = M["scene2"]
    # shutters
    if not end_mode and t > s2:
        p = eo(prog(t, s2, s2 + 0.9))
        im.paste(SHUTTER, (0, int(-560 + p * 760)), SHUTTER)
        dim = Image.new("RGBA", (W, H), (40, 30, 60, int(70 * p)))
        im.paste(dim, (0, 0), dim)
        d = ImageDraw.Draw(im, "RGBA")
    l0 = EV["l_call"]["start"]
    pL = back(prog(t, l0 - 0.55, l0 + 0.1)) if not end_mode else 1
    pR = back(prog(t, EV["r_call"]["start"] - 0.6, EV["r_call"]["start"])) if not end_mode else 1
    tired = (not end_mode) and t > s2 + 0.4
    if end_mode:
        moodL, moodR = "happy", "happy"
        armsL = "cheer" if t > EV["r_end"]["start"] + 0.3 else "down"
        armsR = "cheer" if t > EV["r_end"]["start"] else "down"
    else:
        moodL = "tired" if tired else "happy"
        moodR = moodL
        armsL = "call" if EV["l_call"]["start"] - 0.1 < t < EV["l_call"]["end"] + 0.2 else ("head" if tired and t > EV["l_left"]["start"] - 0.2 else "down")
        armsR = "call" if EV["r_call"]["start"] - 0.1 < t < EV["r_call"]["end"] + 0.2 else ("head" if tired and t > EV["r_left"]["start"] - 0.2 else "down")
    xL = lerp(-300, 480, pL)
    xR = lerp(W + 300, 1440, pR)
    vendor(d, "L", xL, COUNTER_Y, 1.05, t, talk_amt("Lakshmi", t), moodL, armsL, 0.0)
    vendor(d, "R", xR, COUNTER_Y, 1.05, t, talk_amt("Ramesh", t), moodR, armsR, 1.7)
    im.paste(FG_MARKET, (0, 0), FG_MARKET)
    d = ImageDraw.Draw(im, "RGBA")
    if not end_mode:
        # flying product notes during hook
        for i, (ico, lab, x, y, rot, col, tin) in enumerate([
                ("potato", "Potatoes", 760, 200, -8, NOTE_Y, l0 + 0.3), ("banana", "Bananas", 1000, 150, 6, NOTE_G, l0 + 1.4),
                ("oil", "Oil", 1180, 250, -5, NOTE_O, EV["r_call"]["start"] + 0.2), ("coin", "Tea ₹10", 870, 320, 8, NOTE_P, EV["r_call"]["start"] + 1.1)]):
            p = back(prog(t, tin, tin + 0.45))
            out = prog(t, s2 - 0.2, s2 + 0.3)
            if p > 0 and out < 1:
                fl = math.sin(t * 2 + i) * 8
                paste(im, sticky(lab, 220, 200, col, 30, ico, 0.7), x, y + fl - out * 500, p, 1 - out, rot)
        # "Today's sales?" note
        tin = s2 + 0.7
        p = back(prog(t, tin, tin + 0.45))
        if p > 0:
            paste(im, sticky("Today’s sales?", 360, 200, NOTE_Y, 44), W / 2, 230 + math.sin(t * 2) * 6, p, 1, -4)
            for i, ico in enumerate(["cash", "oil", "gas", "veg"]):
                tq = tin + 0.5 + i * 0.25
                q = back(prog(t, tq, tq + 0.4))
                if q > 0:
                    x = W / 2 + (-300, -120, 120, 300)[i]
                    y = 430 + math.sin(t * 3 + i) * 14
                    paste(im, sticky("?", 150, 150, [NOTE_P, NOTE_O, NOTE_B, NOTE_G][i], 54, ico, 0.55, tape=False), x, y, q * 0.9, 1, (i - 1.5) * 6)
    return im

def sc_invisible(t):
    im = BG_BOARD.copy()
    d = ImageDraw.Draw(im, "RGBA")
    t0 = EV["n1"]["start"] - 0.4
    # left: phone with neat UPI column
    p = eo(prog(t, t0, t0 + 0.5))
    pc = lerp(-300, 470, p)
    sc = phone(im, d, pc, 470, 0.95, "UPI payments")
    for i in range(6):
        ti = t0 + 0.5 + i * 0.35
        q = eo(prog(t, ti, ti + 0.3))
        if q > 0:
            y = sc[1] + 160 + i * 82
            x0 = sc[0] + 18 + (1 - q) * 60
            d.rounded_rectangle((x0, y, sc[2] - 18, y + 64), 16, fill=(225, 245, 255, int(255 * q)), outline=BLUE + (int(255 * q),), width=3)
            d.ellipse((x0 + 12, y + 14, x0 + 48, y + 50), fill=LEAF)
            icon(d, "check", x0 + 30, y + 32, 0.55)
            text(d, (x0 + 62, y + 32), "UPI payment", F(26, "SemiBold"), NAVY, "lm")
    lp = back(prog(t, t0 + 0.6, t0 + 1.0))
    if lp > 0:
        paste(im, sticky("Paytm sees UPI", 380, 110, NOTE_B, 36, tape=False), pc, 90, lp, 1, -2)
    # right: messy invisible costs
    items = [("cash", "Cash", NOTE_G), ("oil", "Oil", NOTE_O), ("gas", "Gas", NOTE_P), ("veg", "Stock", NOTE_G), ("note", "Supplier dues", NOTE_Y), ("milk", "Milk", NOTE_B)]
    pos = [(1060, 330), (1350, 260), (1640, 360), (1120, 600), (1420, 560), (1700, 640)]
    for i, ((ico, lab, col), (x, y)) in enumerate(zip(items, pos)):
        ti = t0 + 1.6 + i * 0.35
        q = back(prog(t, ti, ti + 0.4))
        if q > 0:
            jit = math.sin(t * 4 + i * 1.7) * 10
            paste(im, sticky(lab, 230, 210, col, 28, ico, 0.6), x + jit, y + math.cos(t * 3 + i) * 10, q * 0.95, 0.88, (i % 3 - 1) * 9 + jit * 0.4)
            text(d, (x + 95 + jit, y - 85), "?", F(64, "Black"), TOMATO)
            d = ImageDraw.Draw(im, "RGBA")
    rp = back(prog(t, t0 + 1.4, t0 + 1.8))
    if rp > 0:
        paste(im, sticky("Cash costs: invisible", 440, 110, NOTE_P, 36, tape=False), 1390, 90, rp, 1, 2)
    # big equation note near end of line
    te = EV["n1"]["end"] - 1.6
    ep = back(prog(t, te, te + 0.5))
    if ep > 0:
        paste(im, sticky("Cash + stock + dues = invisible", 760, 150, NOTE_Y, 46), W / 2 + 160, 800, ep, 1, -2)
    return im

def tile_img(label, value, sub, col):
    return sticky(label, 300, 190, col, 26, None, sub=None, tape=False) if False else _tile(label, value, sub, col)

@lru_cache(None)
def _tile(label, value, sub, col):
    im = Image.new("RGBA", (310, 200), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((4, 4, 306, 196), 24, fill=WHITE, outline=INK, width=4)
    d.rounded_rectangle((4, 4, 306, 62), 24, fill=col, outline=INK, width=4)
    d.rectangle((8, 36, 302, 60), fill=col)
    d.line((4, 62, 306, 62), fill=INK, width=4)
    text(d, (155, 34), label, F(26, "Bold"), INK)
    text(d, (155, 118), value, F(54, "Black"), NAVY)
    text(d, (155, 168), sub, F(22, "SemiBold"), (100, 100, 100))
    return shadowed(im, 8, 8, 60)

def sc_product(t):
    im = BG_BLUE.copy()
    d = ImageDraw.Draw(im, "RGBA")
    t3 = M["scene3"]
    lc = EV["l_close"]
    n4 = EV["n4"]
    ls = EV["l_step"]
    # Saathi helper: big intro, then shrinks to the top-left corner
    ps = back(prog(t, t3 + 0.1, t3 + 0.7))
    shrink = eio(prog(t, lc["start"] - 0.9, lc["start"] - 0.3))
    if ps > 0:
        sx = lerp(lerp(-300, 400, ps), 140, shrink)
        sy = lerp(470, 140, shrink)
        ss = lerp(1.25, 0.5, shrink)
        saathi(d, sx, sy, ss, t, talk_amt("Narrator", t) if shrink < 0.5 else 0)
        if shrink < 0.95:
            bp = back(prog(t, t3 + 0.8, t3 + 1.2))
            if bp > 0:
                paste(im, sticky("Speak your day", 380, 120, NOTE_Y, 40, tape=False), sx + 20, sy + 290, bp * (1 - shrink), 1 - shrink, -3)
                d = ImageDraw.Draw(im, "RGBA")
    # Lakshmi bust appears for her voice close
    pl = back(prog(t, lc["start"] - 0.7, lc["start"] - 0.1))
    if pl > 0:
        lx = lerp(-260, 330, pl)
        vendor(d, "L", lx, 1000, 0.95, t, talk_amt("Lakshmi", t), "happy", "down", 0.3)
    # phone
    pp = eo(prog(t, t3 + 0.6, t3 + 1.2))
    phx = lerp(W + 300, 900 if pl <= 0 else lerp(1150, 860, eio(pl)), pp) if pl <= 0 else lerp(1150, 860, eio(pl))
    if pp <= 0:
        return im
    sc = phone(im, d, phx, 470, 1.0)
    pcx = (sc[0] + sc[2]) / 2
    step_mode = t > ls["start"] - 0.4
    if not step_mode:
        rec = lc["start"] - 0.2 <= t <= lc["end"] + 0.2
        mcy = sc[1] + 330
        pulse = 1 + 0.06 * math.sin(t * 6)
        if rec:
            for k in range(3):
                ph = ((t * 0.9 + k / 3) % 1)
                rr = 95 + ph * 90
                d.ellipse((pcx - rr, mcy - rr, pcx + rr, mcy + rr), outline=TOMATO + (int(160 * (1 - ph)),), width=6)
        r = 90 * pulse
        d.ellipse((pcx - r, mcy - r, pcx + r, mcy + r), fill=TOMATO if rec else BLUE, outline=INK, width=5)
        icon(d, "mic", pcx, mcy + 4, 1.25)
        text(d, (pcx, mcy + 140), "Recording…" if rec else "Tap to speak", F(32, "Bold"), NAVY)
        # 30s ring label
        text(d, (pcx, mcy + 185), "30-second voice close", F(22, "SemiBold"), GREY)
        if rec:
            e = talk_amt("Lakshmi", t)
            for k in range(13):
                hh = 10 + 60 * e * (0.5 + 0.5 * math.sin(k * 1.3 + t * 18))
                x = pcx - 150 + k * 25
                d.rounded_rectangle((x - 7, sc[3] - 90 - hh / 2, x + 7, sc[3] - 90 + hh / 2), 6, fill=BLUE)
        else:
            text(d, (pcx, sc[3] - 90), "Kannada · Hindi · English", F(22, "SemiBold"), GREY)
    else:
        # next-step card
        q = back(prog(t, ls["start"] - 0.4, ls["start"]))
        text(d, (pcx, sc[1] + 175), "One next step", F(32, "Bold"), NAVY)
        cb = (sc[0] + 24, sc[1] + 220, sc[2] - 24, sc[1] + 520)
        lay = Image.new("RGBA", (int(cb[2] - cb[0]) + 20, int(cb[3] - cb[1]) + 20), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((0, 0, cb[2] - cb[0], cb[3] - cb[1]), 24, fill=(255, 246, 210), outline=INK, width=4)
        cw = cb[2] - cb[0]
        text_block(ld, cw / 2, 95, "Keep ₹700 aside for tomorrow’s stock.", F(32, "Bold"), INK, cw - 40)
        text_block(ld, cw / 2, 190, "ನಾಳೆಯ ಸಾಮಾನುಗಳಿಗೆ ಏಳು ನೂರು ರೂಪಾಯಿ ಬೇರೆ ಇಡಿ.", F(21, "Medium", KN), (90, 90, 90), cw - 40)
        ld.rounded_rectangle((cw / 2 - 90, 235, cw / 2 + 90, 285), 25, fill=BLUE, outline=INK, width=3)
        ld.polygon([(cw / 2 - 52, 248), (cw / 2 - 52, 272), (cw / 2 - 32, 260)], fill=WHITE)
        text(ld, (cw / 2 + 14, 260), "Listen", F(24, "Bold"), WHITE)
        paste(im, lay, (cb[0] + cb[2]) / 2 + 10, (cb[1] + cb[3]) / 2 + 10, q)
        d = ImageDraw.Draw(im, "RGBA")
    # tiles 2x2 on the right
    tiles = [("Cash sales", "₹3,000", "spoken", NOTE_G), ("Paytm sales", "₹1,500", "spoken", NOTE_B),
             ("Money owed", "₹400", "gas supplier", NOTE_P), ("Tomorrow’s stock", "₹700", "keep aside", NOTE_Y)]
    span = lc["end"] - lc["start"]
    tins = [lc["start"] + 0.6, lc["start"] + span * 0.42, lc["start"] + span * 0.75, n4["start"] + 0.3]
    gx, gy = 1400, 380
    for i, ((lab, val, sub, col), ti) in enumerate(zip(tiles, tins)):
        q = back(prog(t, ti, ti + 0.4))
        if q > 0:
            x = gx + (i % 2 - 0.5) * 340
            y = gy + (i // 2 - 0.5) * 230
            paste(im, _tile(lab, val, sub, col), x, y, q)
    # flow dots phone -> tiles while recording
    if lc["start"] < t < lc["end"] + 0.3:
        for k in range(6):
            ph = (t * 1.2 + k / 6) % 1
            x = lerp(sc[2] + 10, gx - 340, ph)
            y = 470 + math.sin(ph * math.pi * 2) * 20
            d.ellipse((x - 9, y - 9, x + 9, y + 9), fill=BLUE)
    # checked shield + AI/code chips
    sh = back(prog(t, n4["start"] + 1.6, n4["start"] + 2.1))
    if sh > 0:
        im2 = Image.new("RGBA", (220, 220), (0, 0, 0, 0))
        icon(ImageDraw.Draw(im2), "shield", 110, 110, 1.15)
        paste(im, shadowed(im2, 6, 6, 60), gx, gy, sh * 0.9, 1, -6 * (1 - sh))
        paste(im, sticky("Checked numbers", 360, 90, NOTE_G, 32, tape=False), gx, gy + 400, sh, 1, 0)
    c1 = back(prog(t, n4["start"] + 0.1, n4["start"] + 0.5))
    c2 = back(prog(t, n4["start"] + 1.4, n4["start"] + 1.8))
    if c1 > 0:
        paste(im, sticky("AI understands speech", 360, 90, WHITE, 28, tape=False), gx - 200, 100, c1)
    if c2 > 0:
        paste(im, sticky("Code checks the maths", 360, 90, WHITE, 28, tape=False), gx + 200, 100, c2)
        d.line((gx - 15, 100, gx + 15, 100), fill=INK, width=6)
        d.polygon([(gx + 15, 88), (gx + 32, 100), (gx + 15, 112)], fill=INK)
    return im

def sc_credit(t):
    im = BG_BOARD.copy()
    d = ImageDraw.Draw(im, "RGBA")
    t5 = M["scene5"]
    p = back(prog(t, t5 + 0.05, t5 + 0.6))
    vendor(d, "R", lerp(-300, 470, p), 1010, 1.05, t, talk_amt("Ramesh", t), "worried", "head", 1.1)
    notes = [(sticky("Need money for more stock", 460, 220, NOTE_Y, 44), 1250, 230, -3, t5 + 0.3),
             (sticky("Salary slip?", 300, 260, NOTE_P, 30, "folder", 0.9, cross=True), 1060, 600, 5, t5 + 1.3),
             (sticky("Income statement?", 330, 260, NOTE_B, 30, "note", 0.9, cross=True), 1440, 610, -5, t5 + 1.9)]
    for img, x, y, rot, ti in notes:
        q = back(prog(t, ti, ti + 0.45))
        if q > 0:
            paste(im, img, x, y + math.sin(t * 2 + x) * 6, q, 1, rot)
    q = eo(prog(t, t5 + 2.6, t5 + 3.0))
    if q > 0:
        text(d, (1250, 830), "No fixed salary. No clean cash-flow record.", F(34, "Bold"), mix(BG_BOARD.getpixel((1250, 830)), NAVY, q))
    return im

def sc_record(t):
    im = BG_CALM.copy()
    d = ImageDraw.Draw(im, "RGBA")
    n6 = EV["n6"]; n7 = EV["n7"]; t6 = M["scene6"]
    # Day 1..7 timeline
    days = ["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6", "Day 7"]
    x0, x1, ty = 250, 1670, 180
    lp = eo(prog(t, t6 + 0.2, n6["start"] + 2.0))
    if lp > 0:
        d.line((x0, ty + 20, lerp(x0, x1, lp), ty + 20), fill=NAVY, width=6)
    for i, dname in enumerate(days):
        ti = t6 + 0.2 + i * 0.3
        q = back(prog(t, ti, ti + 0.35))
        if q > 0:
            x = lerp(x0, x1, i / 6)
            paste(im, sticky(dname, 170, 120, [NOTE_Y, NOTE_G, NOTE_B, NOTE_P][i % 4], 28, tape=True), x, ty, q, 1, (i % 3 - 1) * 4)
            d.ellipse((x + 50, ty + 22, x + 86, ty + 58), fill=LEAF, outline=INK, width=3)
            icon(d, "check", x + 68, ty + 40, 0.5)
    tq = eo(prog(t, n6["start"] + 0.8, n6["start"] + 1.3))
    if tq > 0:
        text(d, (W / 2, 300), "Sales · Stock costs · Paytm transactions · Dues · Cash gaps", F(30, "SemiBold"), mix(BG_CALM.getpixel((960, 300)), NAVY, tq))
    # score card
    sp = back(prog(t, n6["start"] + 1.0, n6["start"] + 1.5))
    if sp > 0:
        lay = Image.new("RGBA", (500, 400), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((0, 0, 490, 390), 30, fill=WHITE, outline=INK, width=5)
        text(ld, (245, 50), "Saathi cash-flow score", F(30, "Bold"), NAVY)
        val = int(round(lerp(81, 90, eio(prog(t, n6["start"] + 1.5, n6["start"] + 2.8)))))
        text(ld, (160, 165), "81", F(70, "Bold"), GREY)
        ld.line((222, 165, 268, 165), fill=GREY, width=8)
        ld.polygon([(266, 150), (286, 165), (266, 180)], fill=GREY)
        text(ld, (345, 165), str(val), F(96, "Black"), LEAF)
        ld.rounded_rectangle((30, 250, 460, 270), 10, fill=(225, 235, 240))
        ld.rounded_rectangle((30, 250, 30 + 430 * val / 100, 270), 10, fill=LEAF)
        text(ld, (245, 315), "Not a bureau score.", F(25, "Bold"), TOMATO)
        text(ld, (245, 350), "Not a credit decision.", F(25, "Bold"), TOMATO)
        paste(im, shadowed(lay, 8, 8, 60), 390, 600, sp)
    # consent card
    cp = back(prog(t, n7["start"] - 0.2, n7["start"] + 0.3))
    tap = n7["start"] + 1.5
    if cp > 0:
        lay = Image.new("RGBA", (500, 400), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((0, 0, 490, 390), 30, fill=WHITE, outline=INK, width=5)
        ld.rounded_rectangle((150, -2, 340, 0), 1, fill=WHITE)
        text_block(ld, 245, 120, "Share these records with partner lender?", F(32, "Bold"), INK, 420)
        done = t >= tap
        ld.rounded_rectangle((95, 245, 395, 320), 38, fill=LEAF if done else BLUE, outline=INK, width=4)
        text(ld, (260 if done else 245, 283), "I consent", F(32, "Bold"), WHITE)
        if done:
            icon(ld, "check", 150, 283, 0.8)
        text(ld, (245, 360), "You can say no.", F(22, "SemiBold"), GREY)
        paste(im, shadowed(lay, 8, 8, 60), 960, 600, cp)
        d = ImageDraw.Draw(im, "RGBA")
        paste(im, sticky("Consent required", 330, 80, NOTE_Y, 30, tape=False), 960, 385, cp, 1, -2)
        # finger tap ripple
        if tap - 0.5 < t < tap + 0.6:
            fx, fy = 1030, 700 + max(0, (tap - t)) * 120
            d.ellipse((fx - 26, fy - 26, fx + 26, fy + 26), fill=SKIN_L, outline=INK, width=4)
            if t > tap:
                rr = 30 + (t - tap) * 120
                d.ellipse((fx - rr, fy - rr, fx + rr, fy + rr), outline=LEAF + (int(255 * (1 - (t - tap) / 0.6)),), width=6)
    # separate partner lender
    lp2 = back(prog(t, tap + 1.0, tap + 1.5))
    if lp2 > 0:
        for yy in range(380, 860, 30):
            d.line((1290, yy, 1290, yy + 16), fill=GREY, width=4)
        text(d, (960, 880), "Paytm Street Saathi", F(26, "Bold"), NAVY)
        text(d, (1560, 880), "Separate decision-maker", F(26, "Bold"), GREY)
        lay = Image.new("RGBA", (500, 400), (0, 0, 0, 0))
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle((0, 0, 490, 390), 30, fill=(236, 244, 240), outline=INK, width=5)
        icon(ld, "lender", 245, 105, 0.9)
        text(ld, (245, 210), "Partner lender", F(38, "Bold"), INK)
        text_block(ld, 245, 300, "Independently assesses and decides", F(28, "Bold"), (60, 90, 80), 400)
        paste(im, shadowed(lay, 8, 8, 60), 1560, 600, lp2)
        d = ImageDraw.Draw(im, "RGBA")
        ap = eo(prog(t, tap + 1.2, tap + 1.6))
        if ap > 0:
            xa = lerp(1215, 1300, ap)
            d.line((1215, 600, xa, 600), fill=INK, width=8)
            if ap > 0.9:
                d.polygon([(1300, 584), (1322, 600), (1300, 616)], fill=INK)
    return im

END_BG = None

def end_bg():
    y = np.linspace(0, 1, H)[:, None, None]
    a = np.array(NAVY)[None, None, :] * (1 - y) + np.array((0, 120, 200))[None, None, :] * y
    a = np.repeat(a, W, axis=1) + rng.normal(0, 3, (H, W, 1))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def sc_end(t):
    global END_BG
    if END_BG is None:
        END_BG = end_bg()
    base = sc_market(t, end_mode=True)
    t0 = EV["n8"]["start"] - 0.25
    p = eio(prog(t, t0, t0 + 0.6))
    if p <= 0:
        return base
    im = base.copy()
    panel = END_BG.copy()
    d = ImageDraw.Draw(panel, "RGBA")
    d.ellipse((W / 2 - 80, 170, W / 2 + 80, 330), fill=TOMATO, outline=WHITE, width=6)
    icon(d, "mic", W / 2, 254, 1.4)
    text(d, (W / 2, 450), "Paytm Street Saathi", F(104, "Black"), WHITE)
    q1 = eo(prog(t, t0 + 0.5, t0 + 0.9))
    q2 = eo(prog(t, t0 + 1.3, t0 + 1.7))
    q3 = eo(prog(t, t0 + 2.0, t0 + 2.4))
    text(d, (W / 2 - 330, 600), "Speak your day.", F(52, "Bold"), YELLOW + (int(255 * q1),))
    text(d, (W / 2 + 280, 600), "See your cash flow.", F(52, "Bold"), YELLOW + (int(255 * q2),))
    text(d, (W / 2, 690), "Make the next step clearer.", F(46, "SemiBold"), WHITE + (int(255 * q3),))
    d.rounded_rectangle((260, 905, W - 260, 1015), 20, fill=(0, 0, 0, 70))
    text(d, (W / 2, 940), "Credit offers are subject to partner lender assessment, consent and applicable RBI rules.", F(27, "SemiBold"), WHITE)
    text(d, (W / 2, 982), "Paytm does not approve credit.", F(27, "Bold"), WHITE)
    yoff = int((1 - p) * H)
    im.paste(panel, (0, yoff))
    return im

# ---------------- timeline ----------------
S_INVIS = EV["n1"]["start"] - 0.4
SCENES = [
    (0.0, sc_market),
    (S_INVIS, sc_invisible),
    (M["scene3"], sc_product),
    (M["scene5"], sc_credit),
    (M["scene6"], sc_record),
    (M["scene7"], sc_end),
]
XF = 0.35

def frame(t):
    idx = max(i for i, (s, _) in enumerate(SCENES) if t >= s)
    s0, fn = SCENES[idx]
    im = fn(t)
    if idx > 0 and t - s0 < XF:
        prev = SCENES[idx - 1][1](t)
        im = Image.blend(prev, im, eio((t - s0) / XF))
    if t < 0.3:
        im = Image.blend(Image.new("RGB", (W, H), (0, 0, 0)), im, t / 0.3)
    im = im.convert("RGBA")
    subtitle(im, t)
    return im.convert("RGB")

def render_chunk(args):
    a, b, out = args
    p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                          "-i", "-", "-c:v", "libopenh264", "-b:v", "9M", "-g", "60", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    for f in range(a, b):
        p.stdin.write(frame(f / FPS).tobytes())
    p.stdin.close(); p.wait()
    return out

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "stills":
        os.makedirs("stills", exist_ok=True)
        for ts in sys.argv[2:]:
            frame(float(ts)).save(f"stills/{float(ts):05.2f}.jpg", quality=85)
        sys.exit()
    from multiprocessing import Pool
    nf = int(TOTAL * FPS)
    n = 16
    step = math.ceil(nf / n)
    jobs = [(i, min(nf, i + step), f"seg_{k:02d}.mp4") for k, i in enumerate(range(0, nf, step))]
    with Pool(n) as pool:
        outs = pool.map(render_chunk, jobs)
    with open("segs.txt", "w") as f:
        for o in outs:
            f.write(f"file '{o}'\n")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", "segs.txt", "-i", "mix.wav",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", "final.mp4"], check=True)
    print("done")
