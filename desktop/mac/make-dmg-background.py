#!/usr/bin/env python3
"""Draws the picture behind the icons in the disk image window (desktop/mac/dmg-background.png).
Window content area is 660 x 440 points; the PNG is 2x (1320 x 880, 144 dpi) so it is sharp on Retina screens.
Icon positions (set in build.sh) must match: app (170,165), Applications (490,165), guide (330,335)."""
from PIL import Image, ImageDraw, ImageFont
import os
S = 2; W, H = 660 * S, 440 * S
F = '/usr/share/fonts/opentype/inter/'
def font(name, size): return ImageFont.truetype(F + name, size * S)
img = Image.new('RGB', (W, H), '#ffffff')
px = img.load()
for y in range(H):                      # soft pink wash, top to bottom
    t = y / H
    for x in range(W):
        u = x / W
        r = int(255 - 6 * t * (1 - u) - 10 * t); g = int(255 - 18 * t - 6 * (1 - u) * t); b = int(255 - 10 * t - 14 * t * u)
        px[x, y] = (r, g, b)
d = ImageDraw.Draw(img)
red = '#e8475f'; ink = '#14121a'; grey = '#6a6672'
def center(text, y, fnt, fill):
    w = d.textlength(text, font=fnt); d.text(((W - w) / 2, y * S), text, font=fnt, fill=fill)
center('Install Multiport Games', 26, font('Inter-ExtraBold.otf', 28), ink)
center('Drag the app onto the Applications folder', 66, font('Inter-Medium.otf', 15), grey)
# arrow between the two icons (icons are drawn by Finder at y=165)
ay = 165 * S; x0, x1 = 262 * S, 398 * S; wdt = 7 * S
d.line([(x0, ay), (x1 - 14 * S, ay)], fill=red, width=wdt)
d.line([(x1 - 30 * S, ay - 24 * S), (x1, ay)], fill=red, width=wdt)
d.line([(x1 - 30 * S, ay + 24 * S), (x1, ay)], fill=red, width=wdt)
for cx, cy in ((x0, ay), (x1 - 30 * S, ay - 24 * S), (x1 - 30 * S, ay + 24 * S), (x1, ay)):
    d.ellipse([cx - wdt / 2, cy - wdt / 2, cx + wdt / 2, cy + wdt / 2], fill=red)
# divider + help block under the icons
d.line([(60 * S, 262 * S), (600 * S, 262 * S)], fill='#ecd9dd', width=S)
center('First time opening it? macOS may ask you to confirm.', 270, font('Inter-SemiBold.otf', 13), ink)
center('Open  "How to install"  below for the exact steps.', 290, font('Inter-Regular.otf', 13), grey)
center('macOS 15 or newer: System Settings > Privacy & Security > Open Anyway.', 410, font('Inter-Regular.otf', 12), grey)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dmg-background.png')
img.save(out, dpi=(144, 144)); print('wrote', out, img.size)
