from pathlib import Path
from PIL import Image,ImageDraw
ids='mochi waffles pepper biscuit clementine juniper pixel duchess'.split()
out=Path('review/m3-resident-faces')
for tier in ['desktop','phone','low']:
 for group,views,size in [('rest',['front','three'],(320,240)),('expressions',['blink','snarl','whiskers_forward','groom'],(200,150))]:
  w,h=size;columns=len(views)*2;board=Image.new('RGB',(columns*w,len(ids)*(h+24)+40),'#182328');d=ImageDraw.Draw(board)
  for col,(view,version) in enumerate((v,s) for v in views for s in ['before','after']):d.text((col*w+8,12),f'{tier} {view} {version}',fill='white')
  for row,id in enumerate(ids):
   for col,(view,version) in enumerate((v,s) for v in views for s in ['before','after']):
    p=Path('/tmp/tux-faces-'+version)/f'{tier}-{id}-{view}.jpg';im=Image.open(p);im=im.resize(size,Image.Resampling.LANCZOS);x,y=col*w,40+row*(h+24);board.paste(im,(x,y));d.text((x+8,y+h+5),id,fill='white')
  board.save(out/f'{tier}-{group}.jpg',quality=88)

# Native 640x480 captures for review of small root/shaft and brow changes.
for group,shots in [('detail-whiskers',['waffles-front','biscuit-whiskers_forward','pepper-groom']),('detail-brow',['pixel-three','biscuit-front'])]:
 board=Image.new('RGB',(1280,len(shots)*504+32),'#182328');d=ImageDraw.Draw(board)
 for row,shot in enumerate(shots):
  for col,version in enumerate(['before','after']):
   im=Image.open(Path('/tmp/tux-faces-'+version)/f'desktop-{shot}.jpg')
   assert im.size==(640,480)
   x,y=col*640,row*504+32;board.paste(im,(x,y));d.text((x+8,y-20),f'{shot} {version}',fill='white')
 board.save(out/f'{group}.jpg',quality=94)
