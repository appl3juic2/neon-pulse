#!/usr/bin/env python3
"""NEON PULSE — OG 공유 카드(1200x630) 생성 스크립트."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, random

W, H = 1200, 630
BG = (5, 5, 6)
ACCENT = (125, 249, 255)
DANGER = (255, 77, 109)
GOLD = (220, 214, 192)

FONT_KR = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
FONT_MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"

random.seed(7)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def radial(w, h, color, cx, cy, r, power=2.0):
    img = Image.new("RGB", (w, h), (0, 0, 0))
    px = img.load()
    for y in range(h):
        for x in range(w):
            d = math.hypot(x - cx, y - cy) / r
            if d >= 1:
                continue
            v = (1 - d) ** power
            px[x, y] = (int(color[0] * v), int(color[1] * v), int(color[2] * v))
    return img


def spaced_text(draw, xy, text, font, fill, tracking=0):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += draw.textlength(ch, font=font) + tracking
    return x - tracking - xy[0]


base = Image.new("RGB", (W, H), BG)

# 은은한 상단 글로우
glow = radial(W, H, (26, 28, 38), W * 0.5, H * 0.28, W * 0.85, 2.2)
base = Image.blend(base, Image.blend(base, glow, 0.85), 1.0)
base = Image.composite(Image.blend(base, glow, 0.55), base, Image.new("L", (W, H), 0))
base = Image.blend(Image.new("RGB", (W, H), BG), glow, 0.9).point(lambda v: v)
base = Image.blend(Image.new("RGB", (W, H), BG), base, 0.9)

# 격자
grid = Image.new("RGB", (W, H), (0, 0, 0))
gd = ImageDraw.Draw(grid)
step = 60
for x in range(0, W + step, step):
    gd.line([(x, 0), (x, H)], fill=(12, 12, 16))
for y in range(0, H + step, step):
    gd.line([(0, y), (W, y)], fill=(12, 12, 16))
base = Image.blend(base, Image.blend(base, grid, 0.55), 0.9)

img = base.convert("RGB")
draw = ImageDraw.Draw(img, "RGBA")

# 프레임
draw.rectangle([26, 26, W - 27, H - 27], outline=(255, 255, 255, 26), width=1)
tl = 34
for (cx, cy, dx, dy) in [(26, 26, 1, 1), (W - 27, 26, -1, 1), (26, H - 27, 1, -1), (W - 27, H - 27, -1, -1)]:
    draw.line([(cx, cy), (cx + dx * tl, cy)], fill=ACCENT + (150,), width=2)
    draw.line([(cx, cy), (cx, cy + dy * tl)], fill=ACCENT + (150,), width=2)

f_title = ImageFont.truetype(FONT_MONO, 0 + 88)
f_kor = ImageFont.truetype(FONT_KR, 27)
f_small = ImageFont.truetype(FONT_MONO, 15)
f_tag = ImageFont.truetype(FONT_MONO, 13)

LEFT = 92
# 상단 라벨
kd = draw
kd.ellipse([LEFT, 128, LEFT + 6, 134], fill=ACCENT + (255,))
spaced_text(kd, (LEFT + 16, 120), "REACTION ARCADE  ·  1 CUT", f_tag, (138, 138, 151), 3.2)

# 타이틀 (자간 크게, 흰색)
y = 168
title = "NEON PULSE"
tracking = 6
x = LEFT
for ch in title:
    kd.text((x + 1, y + 2), ch, font=f_title, fill=(0, 0, 0, 120))
    x += kd.textlength(ch, font=f_title) + tracking
x = LEFT
for ch in title:
    kd.text((x, y), ch, font=f_title, fill=(238, 238, 244, 255))
    x += kd.textlength(ch, font=f_title) + tracking

# 구분선
draw.line([(LEFT, 292), (LEFT + 150, 292)], fill=ACCENT + (200,), width=2)

# 서브 카피
draw.text((LEFT, 320), "10초를 버텨라. 60초면 전설.", font=f_kor, fill=(228, 228, 236, 255))
draw.text((LEFT, 362), "손가락 하나로 코어를 끌어, 사방에서 날아오는 네온 파편을 피한다.", font=f_kor,
          fill=(134, 134, 143, 255))

# 스펙 라인
draw.text((LEFT, 438), "1 TAP START", font=f_small, fill=(160, 160, 172, 255))
draw.text((LEFT, 438), "", font=f_small)
draw.text((LEFT + 210, 438), "60 FPS", font=f_small, fill=(160, 160, 172, 255))
draw.text((LEFT + 330, 438), "FREE · NO INSTALL", font=f_small, fill=(160, 160, 172, 255))
draw.line([(LEFT, 470), (LEFT + 470, 470)], fill=(255, 255, 255, 18), width=1)

# 주소
draw.text((LEFT, 492), "appl3juic2.github.io/neon-pulse", font=f_small, fill=(90, 90, 102, 255))

# ---- 코어 그래픽 ----
CX, CY = 930, 320
core = Image.new("RGBA", (W, H), (0, 0, 0, 0))
cd = ImageDraw.Draw(core)

# 외곽 글로우
for r, a in [(210, 16), (170, 24), (140, 34), (110, 50)]:
    cd.ellipse([CX - r, CY - r, CX + r, CY + r], fill=ACCENT + (a,))
core = core.filter(ImageFilter.GaussianBlur(26))
img.paste(Image.alpha_composite(img.convert("RGBA"), core).convert("RGB"), (0, 0))
draw = ImageDraw.Draw(img, "RGBA")

# 회전 링
for r, wdt, a in [(150, 1, 90), (118, 1, 70)]:
    start = 20 if r == 150 else 200
    draw.arc([CX - r, CY - r, CX + r, CY + r], start, start + 120, fill=ACCENT + (a,), width=wdt)
    draw.arc([CX - r, CY - r, CX + r, CY + r], start + 180, start + 300, fill=ACCENT + (a,), width=wdt)

# 코어 본체
R = 54
draw.ellipse([CX - R - 4, CY - R - 4, CX + R + 4, CY + R + 4], fill=(230, 252, 255, 235), outline=ACCENT + (255,), width=2)
draw.ellipse([CX - R + 10, CY - R + 10, CX + R - 10, CY + R - 10], fill=(255, 255, 255, 255))
draw.line([(CX - 22, CY), (CX + 22, CY)], fill=(10, 10, 14, 110), width=2)
draw.line([(CX, CY - 22), (CX, CY + 22)], fill=(10, 10, 14, 110), width=2)

# 파편들
shards = [(-260, -150, 0.5), (-300, 90, 0.9), (150, -180, -0.3), (250, 120, 0.2), (-150, 200, -0.7), (210, -60, 1.2)]
for (dx, dy, ang) in shards:
    sx, sy = CX + dx, CY + dy
    L = 34
    p = [(L, 0), (-8, 12), (-16, 0), (-8, -12)]
    pts = []
    for (px_, py_) in p:
        px = px_ * math.cos(ang) - py_ * math.sin(ang) + sx
        py = px_ * math.sin(ang) + py_ * math.cos(ang) + sy
        pts.append((px, py))
    draw.polygon(pts, fill=DANGER + (215,))
    draw.ellipse([sx + 16, sy - 2, sx + 20, sy + 2], fill=(255, 255, 255, 220))

# 코인 하나
coin = [(CX - 205, CY + 145)]
for (cx, cy) in coin:
    draw.polygon([(cx, cy - 13), (cx + 10, cy), (cx, cy + 13), (cx - 10, cy)], fill=GOLD + (255,))
    draw.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], outline=GOLD + (90,), width=1)

img.save("/workspace/projects/neon-pulse/og.png", "PNG", optimize=True)
print("saved", img.size)
