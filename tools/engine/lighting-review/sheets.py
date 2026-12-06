"""Compose unretouched browser screenshots into small review sheets (requires Pillow)."""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageStat, ImageDraw, ImageFont

source = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/m3-lighting')
out = Path('review/m3-lighting')
try:
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 19)
except OSError:
    font = ImageFont.load_default(size=19)
on = Image.open(source / 'desktop-mochi-on.png').convert('RGB')
off = Image.open(source / 'desktop-mochi-off.png').convert('RGB')
difference = ImageChops.difference(on, off)
print('Mochi shadow delta bbox:', difference.getbbox(), 'mean RGB:', ImageStat.Stat(difference).mean)
sheet = Image.new('RGB', (1200, 740), '#eef0eb')
draw = ImageDraw.Draw(sheet)
for i, (file, label) in enumerate([
    ('desktop-room.png', 'Baked Desktop · actual café'),
    ('ultra-room.png', 'Ultra raycast GI · same camera'),
]):
    image = Image.open(source / file).convert('RGB')
    image.thumbnail((590, 369))
    sheet.paste(image, (i * 600 + 5, 35))
    draw.text((i * 600 + 12, 10), label, font=font, fill='#172c2c')
for i, (file, label) in enumerate([
    ('desktop-mochi-on.png', 'Mochi · posed shadow ON'),
    ('desktop-mochi-off.png', 'Same pose and tier · shadow OFF'),
]):
    image = Image.open(source / file).crop((350, 270, 750, 470)).resize((590, 295))
    sheet.paste(image, (i * 600 + 5, 434))
    draw.text((i * 600 + 12, 409), label, font=font, fill='#172c2c')
sheet.save(out / 'phase1-room-shadow.webp', quality=83, method=6)
if not (source / 'low-mochi-on.png').exists():
    raise SystemExit(0)
move = Image.new('RGB', (1200, 675), '#eef0eb')
draw = ImageDraw.Draw(move)
for i, (file, label) in enumerate([
    ('desktop-mochi-on.png', 'Desktop · posed shadow'),
    ('desktop-mochi-moved.png', 'Desktop · real Mochi moved'),
    ('desktop-mochi-direction.png', 'Desktop · changed light direction'),
    ('low-mochi-on.png', 'Low · no posed shadow shader'),
]):
    image = Image.open(source / file).crop((350, 270, 750, 470)).resize((590, 295))
    x, y = i % 2 * 600, i // 2 * 337
    move.paste(image, (x + 5, y + 34))
    draw.text((x + 12, y + 8), label, font=font, fill='#172c2c')
move.save(out / 'phase1-shadow-motion-low.webp', quality=83, method=6)
