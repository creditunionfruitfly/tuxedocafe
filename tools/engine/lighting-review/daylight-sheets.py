"""Arrange actual production screenshots; no scene pixels are retouched."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
source = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/m3-lighting-production')
out = Path('review/m3-lighting')
try:
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 20)
except OSError:
    font = ImageFont.load_default(size=20)
scenarios = [('sunrise', '06:30 · clear sunrise'), ('noon', '12:00 · clear noon'),
             ('overcast', '12:00 · overcast'), ('sunset', '17:30 · clear sunset'), ('night', '00:00 · moonlight')]
for view in ['window', 'outdoor']:
    sheet = Image.new('RGB', (1440, 674), '#eef0eb')
    draw = ImageDraw.Draw(sheet)
    for i, (name, label) in enumerate(scenarios):
        x, y = i % 3 * 480, i // 3 * 337
        image = Image.open(source / f'{view}-{name}.png').convert('RGB')
        image.thumbnail((470, 294))
        sheet.paste(image, (x + 5, y + 35))
        draw.text((x + 12, y + 9), label, font=font, fill='#172c2c')
    for j, text in enumerate(['Tuxedo Cafe · actual production renderer', f'Ultra · {view} inspection camera', 'Fixed local time and authored weather', 'Same camera, exposure and viewport', 'UI hidden; original screenshot pixels']):
        draw.text((976, 375 + j * 35), text, font=font, fill='#172c2c')
    sheet.save(out / f'phase2-{view}-daylight.webp', quality=83, method=6)
sheet = Image.new('RGB', (1200, 815), '#eef0eb')
draw = ImageDraw.Draw(sheet)
for i, (name, label) in enumerate([('ultra-noon', 'Ultra · clear noon'), ('ultra-night', 'Ultra · midnight'), ('baked-noon', 'Baked Desktop · clear noon'), ('baked-night', 'Baked Desktop · midnight')]):
    x, y = i % 2 * 600, i // 2 * 407
    image = Image.open(source / f'{name}.png').convert('RGB')
    image.thumbnail((590, 369))
    sheet.paste(image, (x + 5, y + 35))
    draw.text((x + 12, y + 10), label, font=font, fill='#172c2c')
sheet.save(out / 'phase2-room-day-night.webp', quality=83, method=6)
