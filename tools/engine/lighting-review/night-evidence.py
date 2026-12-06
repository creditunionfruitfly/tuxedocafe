"""Compare original, unretouched production captures; values are display-relative, never lux."""
import json
import argparse
import hashlib
from urllib.request import urlopen
from urllib.parse import urljoin
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageChops, ImageStat
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--before', default='/tmp/m3-night-before')
parser.add_argument('--after', default='/tmp/m3-night-final')
parser.add_argument('--before-commit', default='c4fec93')
parser.add_argument('--after-commit', required=True)
parser.add_argument('--bundle-dir', type=Path, required=True, help='Actual Vite JavaScript output directory, such as dist/bundle.')
parser.add_argument('--served-bundle-url', required=True, help='URL of that exact directory on the reviewed production server.')
args = parser.parse_args()
before, after = Path(args.before), Path(args.after)
out = Path('review/m3-night-lighting')
out.mkdir(parents=True, exist_ok=True)
try:
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 19)
except OSError:
    font = ImageFont.load_default(size=19)
regions = {
    'room': {'ceiling': [300, 20, 760, 125], 'back_wall_counter': [190, 235, 430, 300], 'floor_furniture': [290, 480, 640, 625], 'outside_sky': [765, 210, 805, 265], 'outside_tree': [540, 240, 580, 310]},
    'window': {'ceiling': [600, 20, 900, 100], 'tabletop': [420, 450, 650, 550], 'window_frame': [305, 185, 318, 365], 'plaster_wall': [140, 200, 240, 300], 'ceramic_cup': [552, 476, 575, 490], 'outside_sky': [460, 210, 520, 270], 'outside_tree': [330, 230, 390, 330]},
    'outdoor': {'sky': [450, 210, 580, 390], 'tree': [90, 230, 300, 500]},
}
def measure(image, box):
    crop = image.crop(box).convert('RGB')
    values = list(crop.get_flattened_data() if hasattr(crop, 'get_flattened_data') else crop.getdata())
    rgb = [sum(v[k] / 255 for v in values) / len(values) for k in range(3)]
    srgb, linear = [], []
    for pixel in values:
        encoded = [v / 255 for v in pixel]
        decoded = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in encoded]
        srgb.append(sum(v * w for v, w in zip(encoded, [.2126, .7152, .0722])))
        linear.append(sum(v * w for v, w in zip(decoded, [.2126, .7152, .0722])))
    linear.sort()
    return {'mean_srgb_rgb': rgb, 'mean_srgb_luminance': sum(srgb) / len(srgb), 'mean_linear_luminance': sum(linear) / len(linear), 'median_linear_luminance': linear[len(linear) // 2], 'p95_linear_luminance': linear[int(len(linear) * .95)]}
rows = []
def reports(root):
    records = [json.loads(p.read_text()) for p in sorted(root.glob('report-*.json'))]
    return {row['name']: row for row in records}
old, new = reports(before), reports(after)
for name, candidate in new.items():
    original = old[name]
    a, b = Image.open(before / (name + '.png')).convert('RGB'), Image.open(after / (name + '.png')).convert('RGB')
    samples = {}
    for label, box in regions[name.split('-')[1]].items():
        first, second = measure(a, box), measure(b, box)
        samples[label] = {'pixels_xyxy': box, 'before': first, 'after': second, 'linear_ratio': second['mean_linear_luminance'] / max(1e-8, first['mean_linear_luminance'])}
    difference = ImageChops.difference(a, b)
    difference_pixels = difference.get_flattened_data() if hasattr(difference, 'get_flattened_data') else difference.getdata()
    image_difference = {
        'identical': difference.getbbox() is None,
        'changed_pixels': sum(pixel != (0, 0, 0) for pixel in difference_pixels),
        'maximum_absolute_channel_difference_255': max(high for low, high in difference.getextrema()),
        'mean_absolute_channel_difference_255': ImageStat.Stat(difference).mean,
        'difference_bounds_xyxy': difference.getbbox(),
    }
    counts = ['drawCalls', 'triangles', 'catShadows', 'lighting', 'cats']
    rows.append({'name': name, 'before_runtime': original, 'after_runtime': candidate, 'regions': samples, 'counts_and_mode_unchanged': all(original['metrics'].get(k) == candidate['metrics'].get(k) for k in counts), 'full_image_difference': image_difference})
bundle_files = sorted(args.bundle_dir.glob('*.js'))
applications = [p for p in bundle_files if p.name.startswith('index-')]
workers = [p for p in bundle_files if p.name.startswith('worker-')]
if not applications or not workers:
    parser.error('The bundle directory must contain the application and GI worker JavaScript chunks.')
bundle_manifest = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in bundle_files}
served_manifest = {}
for name in bundle_manifest:
    with urlopen(urljoin(args.served_bundle_url.rstrip('/') + '/', name), timeout=10) as response:
        served_manifest[name] = hashlib.sha256(response.read()).hexdigest()
if served_manifest != bundle_manifest:
    raise ValueError('The local bundle files do not match the reviewed production server.')
with urlopen(urljoin(args.served_bundle_url.rstrip('/') + '/', '../'), timeout=10) as response:
    served_html = response.read().decode()
if not any(p.name in served_html for p in applications):
    raise ValueError('The production HTML does not reference the recorded application chunk.')
bundle_digest = hashlib.sha256(''.join(f'{name} {digest}\n' for name, digest in bundle_manifest.items()).encode()).hexdigest()
report = {
    'conditions': {
        'original': f'Commit {args.before_commit}, production build on port 4197.',
        'candidate': f'Commit {args.after_commit}, production build on port 4196. This is the selected 0278083-equivalent ceiling-return renderer.',
        'viewport': [1024, 640],
        'device_pixel_ratio': 1,
        'clock': '5 December 2026 in America/New_York; preview pinned to 00:00 or 12:00.',
        'renderer': 'Chromium with SwiftShader software WebGL2. These are desktop browser captures with forced tiers.',
        'luminance': 'Encoded sRGB luminance uses Rec. 709 weights. Linear Rec. 709 luminance first decodes each sRGB channel. Values describe the tone-mapped display image, not scene irradiance or lux.',
        'regions': 'Matched rectangles sample indoor surfaces separately from clear sky and foliage. Indoor regions exclude lamp emitters and windows. Pixel coordinates are recorded for every sample.',
        'comparison': 'The full decoded RGB images are compared before resizing or adding labels. The noon controls and outdoor garden view have explicit full-image difference results.',
    },
    'source_identity': {
        'before_commit': args.before_commit,
        'after_commit': args.after_commit,
        'equivalent_previous_after_commit': '0278083',
        'after_javascript_bundle_set_sha256': bundle_digest,
        'hash_method': "SHA-256 of the UTF-8 manifest formed by sorting JavaScript file names and concatenating each file name, one space, its hexadecimal SHA-256 digest and a newline.",
        'after_javascript_bundle_manifest': bundle_manifest,
        'bundle_directory': str(args.bundle_dir),
        'verified_served_bundle_url': args.served_bundle_url,
        'served_bundle_files_match': served_manifest == bundle_manifest,
        'application_chunks': [p.name for p in applications],
        'worker_chunks': [p.name for p in workers],
    },
    'comparisons': rows,
}
timing = out / 'phone-frame-timing.json'
if timing.exists():
    report['phone_frame_timing'] = json.loads(timing.read_text())
(out / 'night-comparison.json').write_text(json.dumps(report, indent=2) + '\n')
for file, cases in [('night-before-after.webp', [('ultra-room-night', 'Ultra · clear midnight'), ('desktop-room-night', 'Baked Desktop · clear midnight')]), ('night-window-exterior.webp', [('ultra-window-night', 'Ultra · through café window'), ('ultra-outdoor-night', 'Ultra · outdoor inspection')])]:
    sheet = Image.new('RGB', (1200, 815), '#eef0eb')
    draw = ImageDraw.Draw(sheet)
    for row, (name, label) in enumerate(cases):
        for col, (root, stamp) in enumerate([(before, 'Original'), (after, 'Warm night candidate')]):
            image = Image.open(root / (name + '.png')).convert('RGB')
            image.thumbnail((590, 369))
            x, y = col * 600, row * 407
            sheet.paste(image, (x + 5, y + 35))
            draw.text((x + 12, y + 9), label + ' · ' + stamp, font=font, fill='#172c2c')
    sheet.save(out / file, quality=85, method=6)
    (out / (file + '.prov.yaml')).write_text("source: Original Tuxedo Cafe production renderings from c4fec93 and the candidate identified in night-comparison.json\ntool: Playwright Chromium with SwiftShader; Pillow contact sheet\ndate: '2026-12-06'\nlicense: CC0-1.0\nauthor_role: engine\nnotes: Matched time, camera, exposure and viewport. UI hidden. Source code hashes and pixel measurements are recorded in night-comparison.json. Scene pixels are unretouched.\n")
for row in rows:
    if row['name'] in ['ultra-room-night', 'desktop-room-night', 'phone-room-night', 'low-room-night', 'ultra-outdoor-night']:
        print(row['name'], {name: round(data['linear_ratio'], 3) for name, data in row['regions'].items()}, 'counts unchanged', row['counts_and_mode_unchanged'])
