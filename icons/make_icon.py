"""하루 영어 한 문장 아이콘 — 남색→하늘 그라데이션 + 흰 말풍선 안에 'Aa'. 사용: python make_icon.py"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
BOLD = r'C:\Windows\Fonts\arialbd.ttf'
KO = r'C:\Windows\Fonts\malgunbd.ttf'
C1, C2 = (30, 58, 138), (14, 165, 233)
ACC = (249, 115, 22)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw(S, maskable):
    g = Image.new('RGB', (64, 64))
    px = g.load()
    for y in range(64):
        for x in range(64):
            px[x, y] = lerp(C1, C2, (x + y) / 126)
    im = g.resize((S, S), Image.BICUBIC).convert('RGBA')
    d = ImageDraw.Draw(im)
    k = 0.72 if maskable else 1.0
    u = S * k / 100
    o = (S - S * k) / 2
    X = lambda v: o + v * u
    # 말풍선
    d.rounded_rectangle([X(16), X(18), X(84), X(70)], radius=14 * u, fill=(255, 255, 255))
    d.polygon([(X(30), X(68)), (X(46), X(68)), (X(28), X(84))], fill=(255, 255, 255))
    f = ImageFont.truetype(BOLD, int(30 * u))
    t = 'Aa'
    w = d.textlength(t, font=f)
    d.text((X(50) - w / 2, X(26)), t, font=f, fill=C1)
    # 아래 주황 점 1개(= 하루 한 문장)
    d.ellipse([X(64), X(52), X(74), X(62)], fill=ACC)
    return im


for name, S, m in [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('icon-maskable-512.png', 512, True)]:
    draw(S, m).save(os.path.join(HERE, name))
print('ok')
