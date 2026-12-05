"""Build contact sheets from the capture runner's matched, unmodified café frames."""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument('captures', type=Path)
parser.add_argument('output', type=Path)
parser.add_argument('--flow', type=Path, help='Matched captures from capture-flow.mjs')
parser.add_argument('--expressions', action='store_true', help='Include the expression subset from capture.mjs')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
font_path = '/System/Library/Fonts/Supplemental/Arial.ttf'

def font(n):
    try:
        return ImageFont.truetype(font_path,n)
    except OSError:
        return ImageFont.load_default(size=n)

def sheet(filename, title, caption, rows, cell=320):
    h = 3 * cell // 4
    groups = max(map(len, rows))
    result = Image.new('RGB', (groups*(2*cell+12)+24, 90+len(rows)*(h+32)+12), '#f2efea')
    draw=ImageDraw.Draw(result)
    draw.text((12,8),title,font=font(26),fill='#242321')
    draw.text((12,46),caption,font=font(16),fill='#44423d')
    for row,pair in enumerate(rows):
        y=80+row*(h+32)
        for col,(name,key) in enumerate(pair):
            tier,shot=key.split('/')
            for version,prefix in (('before','Before'),('final','After')):
                x=12+(col*2+(version=='final'))*cell+col*12
                draw.text((x,y),f'{name}  ·  {prefix}',font=font(16),fill='#242321')
                pic=Image.open(args.captures/version/tier/(shot+'.jpg'))
                result.paste(pic.resize((cell,h),Image.Resampling.LANCZOS),(x,y+24))
    result.save(args.output/(filename+'.jpg'),quality=89,optimize=True)

def matrix(filename,title,desc,selections):
    pairs=[(name,'desktop/'+key) for name,key in selections]
    sheet(filename,title,desc,[pairs[i:i+2] for i in range(0,len(pairs),2)])

matrix('01-mochi','Mochi | Chest and hindquarters','Matched desktop café frames. Clay reveals form beneath the coat.',[
 ('Rest · front','rest-front-clay'),('Rest · rear','rest-rear-clay'),('Rest · side','rest-side-clay'),('Idle · side','idle-side-clay'),('Walk · side','walk-side-clay'),('Walk · rear','walk-rear-clay'),
 ('Sit · side','sit-side-clay'),('Crouch · side','crouch-side-clay'),('Leap · side','leap-side-clay'),('Landing · rear','land-rear-clay')])
matrix('02-muzzle','Mochi | Muzzle and mouth','Head-relative close-up, root raised 45 cm in both passes for camera clearance.', [
 ('Rest · front','rest-muzzle-front-clay-headlocal'),('Rest · profile','rest-muzzle-side-clay-headlocal'),('Rest · front coat','rest-muzzle-front-coat-headlocal'),('Rest · profile coat','rest-muzzle-side-coat-headlocal'),
 ('Drinking · front','drink-muzzle-front-clay-headlocal'),('Drinking · profile','drink-muzzle-side-clay-headlocal'),('Face groom · profile','groom-muzzle-side-clay-headlocal'),('Flank groom · profile','flank-muzzle-side-clay-headlocal')])
matrix('03-topology','Mochi | Topology and UV grid','Wireframe on the exported skinned mesh. Cyan and red grid axes follow UV0 across each island.',[
 ('Rest · side wire','rest-side-wire'),('Walk · rear wire','walk-rear-wire'),('Rest · face wire','rest-muzzle-front-wire'),('Crouch · front wire','crouch-front-wire'),
 ('Rest · side UV','rest-side-grid'),('Walk · rear UV','walk-rear-grid'),('Muzzle · front UV','rest-muzzle-front-grid'),('Landing · side UV','land-side-grid')])
ids=['mochi','waffles','pepper','biscuit','clementine','juniper','pixel','duchess']
for i,group in enumerate((ids[:4],ids[4:])):
    matrix(f'0{4+i}-residents','Café residents | Coat and facial landmarks','Walk at 34% of clip. Resident build and eye insets active. Duchess fur cards hidden.',[(id.title(),id+'-'+view) for id in group for view in ('side','muzzle-three')])
sheet('06-lods','Mochi | Tier-selected LODs','The café selects mesh detail at cast load. Each pair shares camera position; distance is measured in metres.',
 [[(f'{tier} · {dist} m',tier+'/distance-'+dist) for dist in ('0.65','1.2','2.1')] for tier in ('desktop','phone','low')], cell=256)
frames=[]
for i in range(32):
    res=Image.new('RGB',(840,345),'#f2efea')
    draw=ImageDraw.Draw(res)
    for col,(version,tag) in enumerate((('before','Before'),('final','After'))):
        draw.text((12+col*420,5),tag+'   |   Mochi',font=font(17),fill='#242321')
        pic=Image.open(args.captures/version/'desktop'/f'motion-{i:02}.jpg')
        res.paste(pic.resize((420,315),Image.Resampling.LANCZOS),(420*col,30))
    frames.append(res)
frames[0].save(args.output/'07-walk-to-sit.webp',save_all=True,append_images=frames[1:],duration=83,loop=0,quality=75)

if args.expressions:
    selected = ['blink', 'snarl', 'whiskers_forward', 'snarl', 'blink', 'whiskers_forward', 'snarl', 'blink']
    matrix('09-expressions', 'Resident expression spot-checks',
           'Authored expression peaks on each resident’s own build. Camera and blend weights match within each pair.', [
               (f"{resident.title()} · {expression.replace('_', ' ')}", f'{resident}-expression-{expression}')
               for resident, expression in zip(ids, selected)
           ])

# These review-only assets show actual game geometry. Keep provenance with every sheet.
for asset in sorted(args.output.glob('0[1-79]-*')):
    if asset.suffix not in {'.jpg', '.webp'}:
        continue
    asset.with_name(asset.name + '.prov.yaml').write_text(
        "source: Matched local café captures from tools/engine/mesh-review/capture.mjs\n"
        "tool: three.js café runtime, Playwright Chromium, Pillow\n"
        "date: '2026-12-05'\n"
        "license: original\n"
        "author_role: engine\n"
        "notes: Before and after at identical camera and clip samples; review only.\n"
    )

if args.flow:
    cell, gap = 320, 16
    board = Image.new('RGB', (4*cell + 3*gap, 80 + 4*(cell+30)), '#f2efea')
    draw = ImageDraw.Draw(board)
    draw.text((gap, 8), 'Coat flow on the moving surface', font=font(26), fill='#242321')
    draw.text((gap, 46), 'Orange arrowheads point along fur growth. Each pair shows the same triangles at 34% walk.', font=font(16), fill='#44423d')
    for i, resident in enumerate(ids):
        for col, version in enumerate(('before', 'after')):
            x = gap + (2*(i % 2)+col)*cell + (i % 2)*gap
            y = 80 + (i // 2)*(cell+30)
            draw.text((x, y), f'{resident.title()}  ·  {version.title()}', font=font(16), fill='#242321')
            with Image.open(args.flow / f'{version}-{resident}.jpg') as pic:
                # Identical crop on both captures. The source frame is 680 × 480.
                crop = pic.crop((90, 76, 494, 480))
                board.paste(crop.resize((cell, cell), Image.Resampling.LANCZOS), (x, y+23))
    filename = args.output / '08-coat-flow.jpg'
    board.save(filename, quality=90, optimize=True)
    filename.with_name(filename.name + '.prov.yaml').write_text(
        "source: Local café captures from tools/engine/mesh-review/capture-flow.mjs\n"
        "tool: three.js café runtime, KTX-Software, Playwright Chromium, Pillow\n"
        "date: '2026-12-05'\nlicense: original\nauthor_role: engine\n"
        "notes: Registered flow vectors skinned and projected on the shaded surface at matched triangle centroids.\n"
    )
