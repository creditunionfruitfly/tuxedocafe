"""Build matched sheets from capture.mjs PNGs; requires Pillow.

Usage: python boards.py BASELINE FINAL TIER VIEW OUTPUT [--native-crop]
VIEW is front/side/rear/three or chest/cheek/flank/tail.
"""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw

parser = argparse.ArgumentParser(description=__doc__)
for name in ['baseline', 'final', 'tier', 'view', 'output']:
    parser.add_argument(name)
parser.add_argument('--native-crop', action='store_true')
args = parser.parse_args()
residents = ['mochi', 'waffles', 'pepper', 'biscuit', 'clementine', 'juniper', 'pixel', 'duchess']
height = 160 if args.native_crop else 240
sheet = Image.new('RGB', (640, len(residents) * (height + 22)), '#152126')
labels = ImageDraw.Draw(sheet)
for row, resident in enumerate(residents):
    for column, (directory, label) in enumerate([(args.baseline, 'baseline'), (args.final, 'phase1')]):
        image = Image.open(Path(directory) / f'{args.tier}-{resident}-{args.view}.png')
        if args.native_crop:
            width, source_height = image.size
            image = image.crop((width // 2 - 160, source_height // 2 - 80,
                                width // 2 + 160, source_height // 2 + 80))
        else:
            image.thumbnail((320, height))
        x, y = column * 320, row * (height + 22)
        sheet.paste(image, (x, y + 22))
        labels.text((x + 6, y + 4), f'{resident} / {label}', fill='white')
sheet.save(args.output, quality=95)
