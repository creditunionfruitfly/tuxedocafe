"""Maven. Parametric cage and guide curves, in millimetres, Y up and Z forward."""
import math, random
from math import sin, cos, pi, sqrt, exp
from pathlib import Path
import numpy as np

ORIGIN = Path(__file__).resolve().parents[2]
OUT = ORIGIN / "public/assets/art/maven"
MORPHS = "BlinkL BlinkR BrowL BrowR Frown CheekL CheekR SmileL SmileR JawOpen Pucker Squint".split()
SIDES = [(1,"L"),(-1,"R")]
# One shared atlas, loose UV islands padded against mip bleed.
TILES = ("face","skin","eye","lip","hair","cream","olive","denim",
         "leather","brass","towel","badge","dark","brow","white","rose")
PAL = {name:i for i,name in enumerate(TILES)}

def unit(v):
    return v/max(np.linalg.norm(v),1e-10)

def mix(a,b,k):
    return a*(1-k)+b*k

def smooth(t):
    t=max(0,min(1,t))
    return t*t*(3-2*t)

def G(x,y,u,v,w,h):
    return exp(-((x-u)/w)**2-((y-v)/h)**2)

def path(points, n):
    """Centripetal-style softened profile preserving artist-defined breakpoints."""
    p=np.array([points[0],*points,points[-1]],float)
    for k in range(len(p)-3):
        a,b,c,d=p[k:k+4]
        for i in range(n):
            u=i/n
            yield b+.5*u*((c-a)+u*((2*a-5*b+4*c-d)+u*(-a+3*b-3*c+d)))
    yield p[-2]

def bind(a,b,w):
    if w<=.001:return a
    if w>=.999:return b
    return {a:1-w,b:w}

def bones():
    B={"Hips":(None,(0,920,0))}
    def chain(root,*joints):
        for name,p in joints:
            B[name]=(root,p)
            root=name
    chain("Hips",("Spine",(0,1045,0)),("Chest",(0,1220,0)),("Neck",(0,1393,0)),("Head",(0,1466,13)))
    chain("Head",("Braid1",(-40,1530,-101)),("Braid2",(-60,1460,-88)),("Braid3",(-71,1398,-88)))
    chain("Hips",("Towel1",(133,947,112)),("Towel2",(140,839,138)))
    for s,l in SIDES:
        chain("Head",("Eye"+l,(32*s,1568,81)))
        chain("Head",("Curl"+l+"1",(70*s,1593,56)),("Curl"+l+"2",(79*s,1512,71)))
        chain("Chest",("Shoulder"+l,(67*s,1363,0)),("UpperArm"+l,(182*s,1327,0)),
              ("Forearm"+l,(246*s,1047,0)),("Hand"+l,(270*s,817,62)))
        for i,f in enumerate(["Thumb","Index","Middle","Ring","Pinky"]):
            a=digits(i,s)
            chain("Hand"+l,*[(f+l+str(j+1),p[:3]) for j,p in enumerate(a[:3])])
        chain("Hips",("Thigh"+l,(95*s,920,0)),("Shin"+l,(106*s,490,21)),("Foot"+l,(116*s,117,-5)),("Toe"+l,(118*s,44,123)))
        chain("Hips",("Hem"+l+"1",(98*s,892,117)),("Hem"+l+"2",(98*s,710,118)))
        chain("Hips",("Tie"+l+"1",(21*s,1021,149)),("Tie"+l+"2",(27*s,910,155)))
    return B

def digits(i,s):
    if i==0:return [(260*s,793,80,14),(251*s,765,104,12),(243*s,742,115,10),(244*s,724,118,8),(245*s,720,118,3)]
    z=[92,72,52,34][i-1]
    y=[734,729,733,739][i-1]
    r=[8.7,9.1,8.6,7.6][i-1]
    h=[74,79,73,59][i-1]
    return [(274*s,y,z,r*1.12),(273*s,y-.44*h,z,r),(267*s,y-.72*h,z+1,r*.85),(257*s,y-.94*h,z+2,r*.79),(254*s,y-h,z+2,3)]

class Surface:
    def __init__(self,name):
        self.name=name
        self.custom={};self.p=[];self.uv=[];self.w=[];self.d=[];self.faces=[]
    def point(self,p,t,bone,u,v,d=None):
        tile=PAL[t]
        self.p.append(p)
        self.uv.append(((tile%4+.035+.93*max(0,min(1,u)))/4,(tile//4+.035+.93*max(0,min(1,v)))/4))
        self.w.append({bone:1} if isinstance(bone,str) else bone)
        self.d.append(d or {})
    def grid(self,width,height,f,flip=False):
        off=len(self.p)
        for j in range(height+1):
            for i in range(width+1):
                f(i/width,j/height,i,j)
                if i and j:
                    a=off+(width+1)*(j-1)+i-1
                    q=(a,a+1,a+width+2,a+width+1)
                    self.faces.append(q[::-1] if flip else q)

def N(a,b,c,d):
    return (a,b,c,d)[lod]

def rings(tile,bone,rows,n=None,sub=1,warp=None,flip=False):
    # Profile from bottom to top. Row = elevation, horizontal and sagittal radii, x and z offsets.
    rows=list(path([tuple(row)+(0,)*(5-len(row)) for row in rows],sub))
    def point(u,v,i,j):
        y,rx,rz,x,z=rows[j]
        a=(u-.5)*2*pi
        p=[x+rx*sin(a),y,z+rz*cos(a)]
        if warp: p=warp(p,a,v)
        w=bone(*p) if callable(bone) else bone
        m.point(p,tile,w,u,v)
    m.grid(n or N(32,22,16,12),len(rows)-1,point,flip)

def egg(tile,bone,p,r,n=None,k=None,warp=None):
    n=n or N(12,10,8,6);k=k or n//2
    def point(u,v,i,j):
        a=(u-.5)*2*pi
        b=(v-.5)*(pi-.015)
        x,y,z=p
        rx,ry,rz=r
        q=(x+rx*cos(b)*sin(a),y+ry*sin(b),z+rz*cos(b)*cos(a))
        if warp:q=warp(q,u,v)
        m.point(q,tile,bone,u,v)
    m.grid(n,k,point)

def rope(tile,bone,rows,n=None,sub=1,normal=(0,0,1),deform=None,shade=(0,1)):
    """Sweep variable sections. Each row contains x,y,z,half-width[,half-depth]."""
    rows=list(path([tuple(row)+(row[-1],)*(5-len(row)) for row in rows],sub))
    prev=None; basis=[]
    for i,r in enumerate(rows):
        tangent=unit(rows[min(i+1,len(rows)-1)][:3]-rows[max(i-1,0)][:3])
        if prev is None:
            prev=normal if abs(np.dot(tangent,normal))<.98 else (1,0,0)
        right=unit(np.cross(tangent,prev))
        prev=unit(np.cross(right,tangent))
        basis.append((right*r[3],prev*r[4]))
    def draw(u,v,i,j):
        a=(u-.5)*2*pi
        r,f=basis[j]
        p=rows[j][:3]+sin(a)*r+cos(a)*f
        w=bone(*p) if callable(bone) else bone
        m.point(p,tile,w,mix(*shade,u),v,deform(p,u,v) if deform else None)
    m.grid(n or N(8,6,5,4),len(rows)-1,draw)

def band(tile,bone,rows,n=2,sub=1,flip=False):
    rows=list(path(rows,sub))
    def point(u,v,i,j):
        x,y,z,dx,dy,dz=rows[j]
        p=(x+(2*u-1)*dx,y+(2*u-1)*dy,z+(2*u-1)*dz)
        w=bone(*p) if callable(bone) else bone
        m.point(p,tile,w,u,v)
    m.grid(n,len(rows)-1,point,flip)

def torso(x,y,z):
    if y<1120:return bind("Hips","Spine",smooth((y-960)/155))
    if y<1350:return bind("Spine","Chest",smooth((y-1120)/140))
    if y<1410:return bind("Chest","Neck",smooth((y-1350)/65))
    return bind("Neck","Head",smooth((y-1410)/70))

def ridge(y,points):
    """Cubic profile with limited tangents to keep the chin and nasal tip rounded."""
    if y<=points[0][0]:return points[0][1]
    if y>=points[-1][0]:return points[-1][1]
    for i,(b,c) in enumerate(zip(points,points[1:])):
        if y>c[0]:continue
        a=points[max(i-1,0)]
        d=points[min(i+2,len(points)-1)]
        span=c[0]-b[0]; t=(y-b[0])/span
        m0=(c[1]-a[1])/(c[0]-a[0])*span if (c[1]-b[1])*(b[1]-a[1])>0 else 0
        m1=(d[1]-b[1])/(d[0]-b[0])*span if (c[1]-b[1])*(d[1]-c[1])>0 else 0
        return mix(b[1],c[1],smooth(t))+t*(1-t)*(m0*(1-t)-m1*t)

bridge=[(1522,0),(1524,2.8),(1526,8),(1529,15.2),(1532,19.2),(1535,20.2),
        (1539,20.1),(1545,17.6),(1551,15.5),(1557,11.9),(1565,7.7),(1573,3.4),(1585,0)]
nose_width=[(1522,3.8),(1526,4.9),(1530,8.1),(1535,11.7),(1539,11.3),(1546,9.6),(1565,9.1),(1582,12)]

def faceShape(x,y,z):
    a=abs(x)
    # Frontal bone and the concavity of the orbit. The bridge recedes under the brows.
    dz=(4.4*G(a,y,0,1601,54,38)+3.7*G(a,y,29,1588,27,9)
        -8.1*G(a,y,32,1569,22,13)-3.5*G(a,y,60,1577,10,21)
        -1.65*G(a,y,0,1575,13,9))
    # Each malar pad rises towards the ear. Leave a hollow below the cheekbone
    # and taper the volume towards the upper lip, without inflating the temple.
    dz+=(9.5*G(a,y,44,1546+(a-44)*.24,23,21)+4.0*G(a,y,30,1532,17,22)
        +5.1*G(a,y,54,1524,13,23)-1.1*G(a,y,49,1510,17,14)
        +1.8*G(a,y,29,1555,12,5)+.5*G(x,y,39,1545,13,16))
    # Narrow, rounded tip, distinct lateral wings and undercut nostril openings.
    if 1522<y<1585:
        w=ridge(y,nose_width)
        dz+=ridge(y,bridge)*exp(-(a/w)**2.48)
    dz+=(7.1*G(a,y,12.5,1532.7,5.35,6.6)
        -5.4*G(a,y,8.2,1528.4,3.2,2.3)-1.55*G(a,y,17.7,1533,3.8,7.3)
        +1.45*G(a,y,0,1527,3.5,4.7))
    # The maxilla supports both lip rolls. Soften the turn into the chin below.
    dz+=(7.6*G(a,y,0,1509,32,26)+1.4*G(a,y,0,1531,21,14)+1.6*G(a,y,0,1499,17,7)
        -1.3*G(a,y,0,1519,3.3,5.6)+1.45*G(a,y,4,1518,2.6,7)
        +2.35*G(a,y,0,1509,18,6)-2.8*G(a,y,25,1509,5,7)
        -1.0*G(a,y,0,1492,17,4)+6.7*G(a,y,0,1479,23,11)
        +1.8*G(a,y,27,1483,15,12))
    # Buccal volume continues from the zygomatic arch into the cheeks.
    # Flattening the front of the maxilla slightly widens the upper lip
    # in plan view without losing the projection seen in profile.
    dz+=(6.8*G(a,y,45,1519,21,25)+4.5*G(a,y,29,1505,19,17)
        +2.95*G(a,y,13,1508,11,13)+2.8*G(a,y,24,1485,20,17)
        +2.8*G(a,y,54,1546,14,14)+1.3*G(a,y,20,1530,10,13))
    return z+dz

def mimics(x,y,z):
    d={}
    for s,l in SIDES:
        a=x*s
        eye=G(a,y,32,1588,26,13)
        smile=G(a,y,24,1508,16,16)
        cheek=G(a,y,37,1541,21,14)
        if eye>.005:d["Brow"+l]=(0,6*eye,0)
        if smile>.005:d["Smile"+l]=(2.5*s*smile,3.1*smile,-1.5*smile)
        if cheek>.005:d["Cheek"+l]=(0,3*cheek,3*cheek)
        if cheek>.01:d["Squint"]=(0,2.5*cheek,cheek)
    q=G(x,y,0,1507,28,12)
    if q>.01:
        d["Pucker"]=(-x*.23*q,0,5*q)
        d["Frown"]=(0,-6*G(abs(x),y,22,1511,13,15),1*q)
    q=smooth((1509-y)/15)*G(x,y,0,1485,53,40)
    if q>.01:d["JawOpen"]=(0,-13*q,-3*q)
    return d

# External facial contour. Coordinates track the front and profile guides.
head=[
 (1459,3,3,67),(1462,24,30,50),(1467,36,46,39),(1475,47,62,26),
 (1481,52,70,19),(1490,58,79,11),(1510,66,89,4),(1531,71,95,-2),
 (1550,73,97,-4),(1568,74,96,-4),(1586,73,96,-6),(1606,73,97,-8),
 (1630,71,95,-10),(1650,62,86,-10),(1666,48,62,-9),(1679,22,31,-9),(1682,3,4,-10)]
curves=[[(p[0],p[i]) for p in head] for i in (1,2,3)]
def profile(y):
    return [ridge(y,c) for c in curves]

def skin(x,y):
    rx,rz,z=profile(y)
    return faceShape(x,y,z+rz*sqrt(max(0,1-(x/rx)**2)))

def sculpt():
    global m
    m=face
    # Higher density in the eyes, nose and lips than along the scalp and occiput.
    base=[1459,1463,1472,1481,1492,1501,1507,1515,1523,1528,1532,1536,1541,1548,
          1555,1562,1568,1575,1585,1601,1622,1644,1665,1682]
    if lod<3:base+=[1467,1477,1487,1497,1511,1526,1530,1539,1559,1579,1678]
    if lod<2:base+=[1461,1470,1484,1504,1519,1525,1534,1544,1551,1565,1572,1593,1634,1655]
    if lod==0:base+=[1475,1495,1499,1509,1513,1517,1521,1527,1529,1531,1533,1535,1537,1540,1546,1553]
    for front in [True,False]:
        ringsY=sorted(base) if front else [p[0] for p in head]
        def point(u,v,i,j):
            y=ringsY[j]
            rx,rz,z=profile(y)
            h=2*u-1
            # Place extra edge loops across the nostrils and Cupid’s bow.
            concentration=.46+.24*G(y,0,1533,0,23,1)
            a=(h*(1-concentration)+h**3*concentration)*pi/2 if front else pi/2+pi*u
            x=rx*sin(a);z+=rz*cos(a)
            if front:z=mix(z,faceShape(x,y,z),smooth(cos(a)*3))
            # Keep the scalp behind the hair cap at the temple, including
            # between the widely spaced edge loops on the Low tier.
            crown=smooth((y-1572)/56)*smooth((abs(x)-28)/26)
            x*=1-.101*crown
            if front:z-=6.2*crown*smooth(cos(a)*3)
            if not front:z+=14*G(x,y,0,1624,46,40)*smooth(-cos(a)*2)
            m.point((x,y,z),"face" if front else "skin","Head",(x+90)/180,(y-1450)/240,mimics(x,y,z) if front else {})
        m.grid(N(68,52,38,26) if front else N(18,12,10,8),len(ringsY)-1,point)
    for s,l in SIDES:
        # Rounded lobule, inset concha and a continuous outer helical fold.
        def pinna(p,u,v):
            x,y,z=p
            return (x+s*2.8*(v-.5),y-1.6*cos((v-.5)*pi),z-6*(v-.5))
        egg("skin","Head",(s*71,1541,1),(10.5,25,15),N(14,12,8,6),N(9,7,5,4),pinna)
        egg("rose","Head",(s*77,1542,4),(4.9,15,9.7),N(10,8,6,5),N(6,5,4,3),pinna)
        if lod<2:
            rope("skin","Head",[(s*78,1527,8,1),(s*81,1540,12,2.4),(s*82,1556,6,2.8),
                (s*80,1560,-3,3),(s*81.5,1551,-8,2.5),(s*81,1539,-7,2),(s*78,1534,-3,1)],5,2)
        eyes(s,l)
    lips()
def eyes(s,l):
    # Globe with inset iris/pupil and projecting wet corneal arc.
    eye="Eye"+l
    cx=s*32; cy=1568
    def globe(x,y):
        return 77-.57*(x*s-32)+8.2*sqrt(max(.002,1-((x-cx)/17.2)**2-((y-cy)/14)**2))
    def white(u,v,i,j):
        x=cx+15.6*(2*u-1)
        y=cy+1.0*s*(2*u-1)-.82+(10.48*v-4.22-.65*s*(2*u-1))*max(0,1-(2*u-1)**2)**.97
        m.point((x,y,globe(x,y)),"white","Head",u,v)
    m.grid(N(22,16,12,8),N(8,6,4,3),white)
    def iris(u,v,i,j):
        a=u*2*pi; r=6.25*v
        x=cx+r*sin(a);y=cy+.47+r*cos(a)
        m.point((x,y,globe(x,y)+.36+1.4*(1-v*v)),"eye",eye,.5+.49*v*sin(a),.5+.49*v*cos(a))
    m.grid(N(28,20,16,12),N(5,4,3,2),iris)
    for sy in [1,-1]:
        def lid(u,v,i,j):
            t=2*u-1
            k=max(0,1-t*t)**.97
            x=(32+15.6*t)*s
            y=cy+1.0*t-.82+sy*k*(6.2 if sy>0 else 4.15)-.65*t*k
            z=globe(x,y)+.88
            outside=cy+sy*(14 if sy>0 else 13)
            xx=x+s*t*v*6
            yy=mix(y,outside,v)
            zz=mix(z,skin(xx,outside)-.7,v)+sin(pi*v)*1.2
            if v>0:zz=mix(zz,skin(xx,yy)-1.2,max(smooth((v-.3)/.7),smooth((abs(t)-.68)/.32)*smooth(v*4)))
            d=mimics(xx,yy,zz)
            dy=(cy+1.15*t-.75-y)*(1-v)
            d["Blink"+l]=(0,dy,3.5*(1-v))
            d["Squint"]=(0,dy*(.24 if sy>0 else .62),1.6*(1-v))
            m.point((xx,yy,zz),"face","Head",.5+xx/180,(yy-1450)/240,d)
        start=len(m.p)
        m.grid(N(24,18,12,9),N(5,4,3,2),lid,s*sy<0)
        # Blend lid shading into the adjacent socket, including at the seam.
        for index in range(start,len(m.p)):
            x,y,z=m.p[index]
            dx=skin(x-.3,y)-skin(x+.3,y)
            dy=skin(x,y-.3)-skin(x,y+.3)
            fold=G(abs(x),y,32,1574,14,2.3) if sy>0 else 0
            m.custom[index]=unit(np.array([dx,dy-.20*fold,.6]))

        if sy==1 and lod<3:
            for n in range(N(18,14,9,0)):
                u=.18+.80*n/N(18,14,9,1)
                t=2*u-1;k=max(0,1-t*t)**.97
                x=(32+15.6*t)*s
                y=cy+1.0*t-.82+k*6.2-.65*t*k
                z=globe(x,y)+1.22
                dy=cy+1.15*t-.75-y
                d={"Blink"+l:(0,dy,3.5),"Squint":(0,dy*.24,1.6)}
                rope("brow","Head",[(x,y,z,.26),(x+s*u*1.9,y+1.3+u*1.7,z+2.8,.05)],3,deform=lambda p,u,v:d)
        # Rose waterline and the tapered black upper rim.
        def lash(u,v,i,j):
            t=2*u-1
            k=max(0,1-t*t)**.97
            x=(32+15.6*t)*s
            y=cy+1.0*t-.82+sy*k*(6.2 if sy>0 else 4.15)-.65*t*k
            z=globe(x,y)+1.25
            dy=cy+1.15*t-.75-y
            d={"Blink"+l:(0,dy,3.5),"Squint":(0,dy*(.24 if sy>0 else .62),1.6)}
            m.point((x+s*(u**7)*v*1.3,y+sy*v*(.14+u*(1.32 if sy>0 else .41)+(.32*k if sy>0 else 0)),z+v*u*1.1),
                    "dark" if sy>0 else "rose","Head",u,v,d)
        m.grid(N(26,18,12,8),1,lash,s*sy<0)
def lips():
    # Cupid's bow, wet inner lips and teeth. Keep the central seam almost closed at rest.
    for row in [-1,0,1,2]:
        def point(u,v,i,j):
            t=2*u-1; a=abs(t); k=1-t**4
            x=26.5*t
            seam=1506+3.2*t*t+.45*sin(2*pi*a)+.36*t
            c=exp(-((a-.23)/.16)**2)
            if row==0: y=seam+(v-.5)*1.8*k
            elif row==2:y=seam+v*2.5*k+.1
            elif row==1:y=seam+k*(.12+v*(4.8+1.85*c))
            else:y=seam-k*(.14+v*8.5)
            if abs(row)==1:
                # Anterior roll of the vermilion, with a projecting central
                # tubercle and paired lobes on the fuller lower lip.
                volume=(2.32+.72*c+1.22*exp(-(t/.21)**2) if row>0 else 4.55+.88*c)
                roll=sin(v*pi)**.76
                z=skin(x,y)-.31+(.74+2.6*k)*(1-v)+volume*roll*k*(1-.66*a)
            else:z=skin(x,y)+(.74 if row==0 else 1.03)
            d=mimics(x,y,z)
            d["JawOpen"]=(0,(-9*(1-v) if row==0 else -(5.4+.6*t*t)*(1-v) if row==2 else -9 if row==-1 else 1)*k,-k*.8)
            m.point((x,y,z),("dark" if row==0 else "lip" if row==2 else "face"),"Head",u if row in [0,2] else .5+x/180,v if row in [0,2] else (y-1450)/240,d)
        m.grid(N(36,28,20,16),N(7,5,4,3) if abs(row)==1 else 1,point,row<0)

def hair():
    global m
    m=body
    # Cranial cap with a high widow's peak. The hairline recedes to the nape behind the ears.
    def round_temple(p):
        # Oval perimeter in plan. Recede the temples softly under the
        # leading curl, with softer volume towards the ears.
        x,y,z=p
        forehead=smooth((z-6)/52)*smooth((y-1546)/52)
        temple=smooth((abs(x)-19)/53)*forehead
        return (x*(1-.04*temple),y+2.8*temple,z-5.6*temple)
    def cap(a,v):
        o=abs(a)
        start=ridge(o,[(0,.69),(.22,.70),(.44,.67),(.73,.53),(1.06,.24),(1.35,-.08),(1.68,-.61),(pi,-.97)])
        angle=mix(start,pi/2-.006,v)
        x=83*cos(angle)*sin(a)
        z=112*cos(angle)*cos(a)-9+7.1*max(0,cos(a))**2*(1-v)**2
        y=1575+119*sin(angle)
        # Sink the hairline into the scalp. Leave the outer sweep loose near the part.
        root=(1-smooth(v*5))*smooth((o-1.15)/.55)
        return round_temple((x*(1-.14*root),y+root*18,z*(1-.27*root)))
    def point(u,v,i,j):
        a=(u-.5)*2*pi
        m.point(cap(a,v),"hair","Head",u,v)
    m.grid(N(44,32,24,20),N(11,9,7,6),point)
    rand=random.Random(4724)
    for s,l in SIDES:
        # A continuous sweep from the curved side part over the temporal
        # ridge to the bun. Guides form a rounded shell in plan as well as
        # elevation. Perturb the strand direction, not the circumference.
        def sweep(u,v,lift=0):
            t=2.29*u+.65
            part=-.172+.19*u+.047*sin(6*u)+.009*sin(22*u)
            wave=sin(pi*u)
            w=1-u
            guides=[
                (part,sin(t),cos(t)),
                (part*w+s*.4*w**.66,.73+.16*wave-.41*u,.81-1.8*u),
                (s*.71*w**.71-.075*w,.55+.14*wave-.34*u,.65-1.65*u),
                (s*.90*w**.78-.04*w,.26+.21*wave-.20*u,.42-1.46*u),
                (s*.98*w**.95,.025+.34*wave,.13-1.17*u),
                (s*.83*w-.062,-.13+.31*wave,-.58-.49*u),
                (s*.5*w-.16,-.21+.18*wave,-.84-.18*u),
                (s*.12*w-.28,-.28+.05*wave,-1)]
            h=v*7
            j=min(6,int(h));k=h-j
            a,b,c,d=[np.array(guides[ii]) for ii in (max(0,j-1),j,j+1,min(7,j+2))]
            q=unit(b+.5*k*((c-a)+k*((2*a-5*b+4*c-d)+k*(-a+3*b-3*c+d))))
            line=u+.015*sin(8*v+u*7+s*2)+.012*sin(4*v+u*18)
            parting=1-smooth(v/.112)
            puff=2.4+4.1*sin(pi*v)+2.1*sin(5.3*u+6.7*v+s)*sin(pi*v)
            puff+=(1.35*sin(43*line+.3*s)+.58*sin(78*line+s))*(1-parting)
            puff+=1.15*sin(15*v+u*7+s)*sin(pi*u)
            puff-=2.6*parting+1.35*(1-smooth(u*18))
            puff+=lift+3.1*max(0,q[2])**2*(1-smooth(u/.55))
            x=q[0]*(81+puff-3.5*G(u,v,.11,.53,.3,.23))
            y=1576+q[1]*(119+puff)
            z=-10+q[2]*(109+puff)+9.7*max(0,q[2])**2
            return round_temple((x,y,z))
        def lock(u,v,i,j):
            p=sweep(u,v)
            # UV follows the grain from the part toward the knot.
            m.point(p,"hair","Head",.05+.9*u+.013*sin(v*6+u*10),v)
        m.grid(N(69,44,26,17),N(33,23,15,12),lock,s>0)
        # A small number of lifted accents. Taper both roots and tips into
        # the surface rather than exposing tube ends at the hairline.
        for i in range(N(14,8,4,1)):
            t=(i+rand.uniform(.3,.75))/N(14,8,4,1)
            phase=rand.uniform(0,pi*2)
            pathrows=[]
            steps=N(22,16,11,8)
            for j in range(steps+1):
                f=j/steps
                v=.05+.9*f
                env=sin(pi*f)**.64
                x,y,z=sweep(t+.021*sin(f*6+phase),v,-3.3+4.6*env)
                pathrows.append((x,y,z,.35+4*env,1.35*env+.1))
            rope("hair","Head",pathrows,N(5,4,4,3),shade=(.2,.57))
        for i in range(N(4,3,2,1)):
            offset=i*1.3
            rows=[(-13+s*.2,1651,76,2),(-13+s*(17+offset),1655+s*3,78-offset,5.9),
                  (s*(43+offset)-3,1636+s*4,67-offset,6.6),(s*(60+offset),1609,54,5.6),
                  (s*64,1580,35,3),(s*49,1558,13,.3)]
            start=len(m.p)
            rope("hair","Head",rows,N(8,6,5,4),N(4,3,2,1))
            for n in range(start,len(m.p)):m.p[n]=round_temple(m.p[n])
        def curl(x,y,z):
            root="Curl"+l
            return bind("Head",root+"1",smooth((1614-y)/50)) if y>1550 else bind(root+"1",root+"2",smooth((1550-y)/63))
        for i in range(N(7,5,3,2)):
            t=rand.uniform(-4,4)
            k=1 if i==0 else rand.uniform(.14,.45)
            q=rand.uniform(-9,11)
            rope("hair",curl,[(s*54,1616,56,3.3*k),(s*(65+t),1586,52,4*k),(s*(72+t),1550,49+q,3.1*k),
                  (s*(82+t),1520+q,61,2.6*k),(s*(77+t),1496+q,70+q,2*k),(s*(67+t),1474+q,58+q,k),
                  (s*(71+t),1452+q,55+q,.12)],N(6,5,4,3),N(4,3,2,1))
        # Sparse hairs leave and re-enter the flow on staggered arcs.
        for i in range(N(13,6,2,0)):
            t=rand.uniform(.021,.81)
            phase=rand.uniform(0,pi*2)
            start=rand.uniform(.02,.43)
            span=rand.uniform(.23,.49)
            rows=[]
            steps=N(17,13,10,7)
            for j in range(steps+1):
                f=j/steps
                env=sin(pi*f)
                x,y,z=sweep(t+.017*sin(4*f+phase),start+f*span,-2.1+env*(5.8+1.8*sin(phase+f*5)))
                rows.append((x,y,z,.09+.17*env))
            rope("hair","Head",rows,3,shade=(.23,.33))
        for i in range(N(8,7,4,2)):
            t=i/N(8,7,4,2)
            rope("hair","Head",[(s*(46-37*t),1519-16*t,-27-15*t,2,2),
                (s*(57-40*t),1525-19*t,-52-22*t,9,7),
                (s*(42-39*t),1537-9*t,-89-9*t,10,7),
                (-28+s*7,1543,-119,4,3)],N(6,5,4,3),N(2,2,1,1))
    # Low bun with loose loops, elastic and a plait falling onto the left shoulder blade.
    egg("hair","Head",(-32,1543,-122),(51,47,47),N(20,16,12,8))
    for i in range(N(12,9,6,4)):
        a=i*2*pi/N(12,9,6,4)
        rows=[]
        for j in range(N(15,10,8,6)+1):
            v=j/N(15,10,8,6)
            b=a+v*2
            r=50*sin(v*pi)
            rows.append((-32+r*cos(b),1543+r*sin(b)*.91,-120-46*cos(v*pi),4+6*sin(v*pi)))
        rope("hair","Head",rows,N(7,6,5,4))
    def plait(x,y,z):
        if y>1495:return bind("Head","Braid1",smooth((1546-y)/42))
        if y>1420:return bind("Braid1","Braid2",smooth((1495-y)/60))
        return bind("Braid2","Braid3",smooth((1420-y)/45))
    for i in range(3):
        rows=[]
        for j in range(N(51,32,24,16)+1):
            t=j/N(51,32,24,16)
            a=t*6*pi+i*2*pi/3
            k=1-.5*t
            rows.append((-42-32*t+15*k*sin(a),1526-159*t,-121+40*t+7*k*sin(2*a),12*k))
        rope("hair",plait,rows,N(8,6,5,4))
    egg("dark","Braid3",(-74,1366,-81),(10,6,10),8,3)
    for i in range(N(7,4,3,2)):
        rope("hair","Braid3",[(-74,1365,-81,4),(-77+i,1341,-96,6),(-82+i*3,1308,-103-i,.35)],5,2)

def arm(s,l):
    up="UpperArm"+l; fore="Forearm"+l;hand="Hand"+l
    def weight(x,y,z):
        if y>=1230:
            # Anchor the proximal sleeve to the clavicle and the medial
            # shoulder cap to the torso as the arm swings underneath it.
            cap=smooth((y-1255)/112)
            inner=smooth((245-abs(x))/87)
            shoulder=cap*(.42+.58*inner)
            return {up:1-shoulder,"Shoulder"+l:shoulder*.35,"Chest":shoulder*.65}
        if y>910:return bind(up,fore,smooth((1105-y)/113))
        return bind(fore,hand,smooth((856-y)/78))
    def sleeve(p,a,v):
        x,y,z=p
        r=1-v*.7
        return (x+s*(3*sin(4*a+v*30)+1.6*cos(5*a+v*21))*r,y+4*sin(2*a+v*4)*r+6*cos(a)*r,z+3*sin(4*a+v*32)*r)
    def shape(tile,rows,warp=None,n=None):
        rings(tile,weight,[(y,a,b,x*s,z) for x,y,z,a,b in rows],n or N(20,16,12,8),warp=warp)
    rolled=[(251,986,21,40,45),(251,985,20,54,58),(250,993,18,58,61),
            (249,1036,9,59,63),(249,1040,5,54,57)]
    rows=[(247,1015,5,49,55),(246,1038,4,61,64),(244,1051,1,63,68),
          (241,1066,-1,56,62),(238,1081,-3,60,67),(233,1104,-2,57,61),
          (224,1140,0,55,60),(208,1228,0,58,63),(181,1296,0,68,69),
          (170,1331,0,64,66),(156,1351,0,55,56),(136,1367,0,33,37),(119,1371,0,5,9)]
    if lod==3:rows=rows[::2]
    shape("cream",rows,sleeve)
    shape("cream",rolled,sleeve)
    # The wrist shares one continuous skin surface from palm to elbow.
    # Three transition loops straddle the joint so waves cannot open a seam.
    shape("skin",[(272,718,65,6,23),(273,731,65,13,37),(273,751,65,18,40),
        (271,778,66,22,37),(270,797,64,23,32),(270,816,62,24,31),
        (269,836,57,25,32),(268,855,51,26,34),(263,898,39,32,41),
        (258,953,25,39,49),(250,1014,14,40,49),(245,1048,0,34,41)],n=N(18,14,10,7))
    for i,name in enumerate(["Thumb","Index","Middle","Ring","Pinky"]):
        rows=digits(i,s)
        def fingers(x,y,z):
            j=0 if y>rows[1][1] else 1 if y>rows[2][1] else 2
            return bind(hand if not j else name+l+str(j),name+l+str(j+1),smooth(.5+(rows[j][1]-y)/19))
        rope("skin",fingers,rows,N(8,7,5,4),N(2,1,1,1))
        if lod==0:
            x,y,z,r=rows[-2]
            egg("rose",name+l+"3",(x+s*(r-.4),y+4,z),(1,5.6,4.2),6,3)

def leg(s,l):
    thigh="Thigh"+l;shin="Shin"+l;foot="Foot"+l;toe="Toe"+l
    def weight(x,y,z):
        if y>713:return bind(thigh,"Hips",smooth((y-824)/157))
        if y>250:return bind(thigh,shin,smooth((561-y)/141))
        if y>100:return bind(shin,foot,smooth((168-y)/93))
        return bind(foot,toe,smooth((z-93)/58))
    def warp(p,a,v):
        x,y,z=p
        r=.3+.7*G(y,0,488,0,89,1)
        return (x+4*r*sin(5*a+v*25),y+16*r*sin(2*a+v*6),z+5*r*cos(4*a+v*29))
    def cut(tile,rows,warp=None,n=None):
        rings(tile,weight,[(y,a,b,x*s,z) for x,y,z,a,b in rows],n or N(20,16,11,8),warp=warp)
    jeans=[(116,143,-4,51,63),(116,177,0,56,67),(115,185,-1,58,72),
        (114,213,0,52,67),(113,272,0,55,65),(110,364,1,61,72),
        (108,420,7,62,72),(106,449,15,61,71),(106,468,17,66,75),
        (106,479,20,60,72),(106,509,19,65,80),(106,539,17,66,74),
        (104,592,14,70,81),(101,687,10,77,88),(95,768,2,87,96),
        (92,835,0,94,107),(86,873,0,81,99),(86,914,0,71,86)]
    cut("denim",jeans if lod<2 else jeans[::2]+[jeans[-1]],warp)
    cut("denim",[(116,133,-4,55,65),(116,138,-4,59,72),(116,167,-4,59,73),(116,171,-4,54,68)])
    # Hand-built toe box widens at the ball. The heel and outsole sit flush on the floor.
    def boot(p,a,v):
        x,y,z=p
        return (x+s*z*.067,(y+4*max(0,cos(a))**6),z)
    cut("dark",[(116,0,45,3,6),(116,0,45,53,118),(116,6,45,54,119),(116,21,45,54,119)],boot)
    cut("leather",[(116,20,45,53,117),(116,34,46,54,117),(116,52,43,52,108),
        (116,65,28,50,93),(116,87,7,46,70),(116,116,-4,45,62),(116,158,-4,47,61)],boot)
    if lod<3:
        n=N(5,4,3,2)
        for i in range(n):
            y=67+13*i
            z=116-1.29*(y-67)+.006*(y-67)**2
            for q in [-1,1]:
                rope("dark",foot,[(116*s+q*22,y,z-12,2.2),(116*s,y+6,z-2,2.1),(116*s-q*22,y+12,z-20,2.2)],4)
                if lod==0:egg("brass",foot,(116*s+q*22,y,z-13),(3.8,3.8,2.1),6,3)
        def seat(u,v,i,j):
            t=u*2-1
            y=739+112*v
            x=s*(97+56*t)
            z=5-(99+12*v)*sqrt(1-.43*t*t)
            m.point((x,y,z),"denim",weight(x,y,z),u,v)
        m.grid(N(8,6,4,3),N(4,3,2,1),seat,s>0)

def apron():
    # Cloth panel, bib and slightly flared hem, weighted to independent skirt tips.
    rows=[(552,221,155,1.77),(564,220,155,1.77),(653,213,155,1.76),
        (746,207,154,1.76),(827,199,152,1.76),(906,191,151,1.73),
        (966,174,132,1.69),(1006,156,119,1.6),(1028,151,116,1.59),
        (1052,151,117,1.59),(1100,157,125,1.44),(1160,166,139,1.08),
        (1210,174,148,.87),(1272,174,133,.72),(1310,171,113,.67)]
    def hem(x,y,z):
        if y>=892:return torso(x,y,z)
        l="L" if x>0 else "R"
        w=smooth((900-y)/112)
        tip=smooth((763-y)/124)
        # The corresponding knee carries the bulk of each side. Preserve
        # secondary swing on the loose edge without exposing the denim.
        return {"Hips":1-w, "Thigh"+l:.72*w, "Hem"+l+"1":.28*w*(1-tip), "Hem"+l+"2":.28*w*tip}
    def cloth(u,v,i,j):
        y,rx,rz,theta=rows[j]
        a=(2*u-1)*theta
        fold=3*sin(a*11+y*.008)+1.8*cos(a*17+y*.018)
        fold*=.5+.6*G(y,0,1040,0,100,1)
        x=(rx+fold)*sin(a)
        z=(rz+fold)*cos(a)+7
        y+=2.5*sin(a*5+y*.008)
        m.point((x,y,z),"olive",hem(x,y,z),u,v)
    m.grid(N(34,26,18,14),len(rows)-1,cloth)
    rings("olive",torso,[(1009,151,122,0,7),(1010,159,123,0,7),(1024,159,123,0,7),(1034,159,123,0,7),(1035,151,122,0,7)],N(28,20,16,10))
    # Stitched chest pocket and a turned top seam.
    def pocket(u,v,i,j):
        x=(u-.5)*174
        y=1097+112*v
        z=135+27*v-24*(2*u-1)**2+4*sin(v*pi)
        m.point((x,y,z),"olive",torso(x,y,z),u,v)
    m.grid(N(12,9,7,4),N(6,5,4,2),pocket)
    for s,l in SIDES:
        # Shoulder straps follow the neck then cross between the shoulder blades.
        band("olive",torso,[(s*92,1291,114,13,0,-s*6),(s*91,1321,97,13,0,-s*5),
            (s*85,1361,72,13,0,-s*2),(s*76,1388,31,13,-s*3,0),(s*76,1390,-18,13,-s*3,0),
            (s*76,1382,-53,13,-s*3,0),(s*61,1353,-95,13,0,s*3),(s*21,1278,-121,13,0,0),
            (-s*17,1208,-126,13,0,-s*1),(-s*53,1142,-116,13,0,-s*3),(-s*107,1054,-87,13,0,-s*7),(-s*125,1024,-78,12,0,-s*8)],3,N(2,2,1,1))
        if lod<3:
            rope("brass","Chest",[(s*91-14,1313,110+s*5,2),(s*91+14,1313,110-s*5,2)],5)
        # Side pockets wrap around the hips.
        def pocket(u,v,i,j):
            a=.43+u*.89
            x=s*(214-15*v)*sin(a);y=732+183*v+14*u
            z=(160+5*v)*cos(a)+8
            m.point((x,y,z),"olive",hem(x,y,z),u,v)
        m.grid(N(9,7,6,4),N(5,4,3,2),pocket,s<0)
        def tie(x,y,z):
            if y>974:return bind("Hips","Tie"+l+"1",smooth((1023-y)/47))
            return bind("Tie"+l+"1","Tie"+l+"2",smooth((937-y)/85))
        rope("olive",tie,[(7*s,1022,136,9,5),(41*s,1034,160,10,4),(66*s,1014,155,10,4),
              (61*s,978,150,9,4),(35*s,983,156,8,4),(10*s,1018,148,8,4)],N(7,6,5,4),N(3,2,1,1))
        band("olive",tie,[(s*9,1022,151,9,0,2),(s*26,985,156,10,0,-2),(s*35,923,168,10,0,-3),
             (s*34,858-12*s,173,10,0,2),(s*27,791-21*s,172,10,3,-3)],2,N(3,2,2,1),True)
    egg("olive","Hips",(0,1021,138),(21,16,17))
    def linen(u,v,i,j):
        x=137-15*v+(u-.5)*99
        y=713+230*v+12*u
        z=177+5*sin(u*pi*4+.5)-25*u-46*(u**2)-11*v+8*sin(pi*v)-19*smooth((v-.91)/.09)
        r=smooth((929-y)/132)*.79
        t=smooth((866-y)/90)
        w={"Towel1":(1-r)*(1-t),"Towel2":(1-r)*t,"ThighL":r}
        m.point((x,y,z),"towel",w,u,v)
    m.grid(N(16,12,9,6),N(12,10,7,4),linen)
    # Wood badge, brass cat pins with tiny enamel faces and modeled ears.
    def name(u,v,i,j):
        x=27+81*u;y=1232+26*v
        z=159-.0031*x*x-8*v
        m.point((x,y,z),"badge","Chest",u,v)
    m.grid(4,1,name)
    for x,y in [(-88,1247),(-53,1266),(67,1277)]:
        z=151-24*(x/90)**2-(y-1240)*.17
        egg("brass","Chest",(x,y,z),(14,12,5),N(12,10,8,6),N(6,5,4,3))
        for q in [-1,1]:
            rope("brass","Chest",[(x+q*8,y+6,z,6),(x+q*12,y+17,z,1)],N(6,5,4,3))
            if lod<3:egg("dark","Chest",(x+q*4,y+1,z+4),(1.8,2,1.4),5,2)

def wardrobe():
    global m
    m=body
    # The first neck loop is exactly the turned inner edge of the collar.
    # Both UV islands share coordinates, tessellation and skin weights.
    collar=(1387,68,58,0,3)
    segments=N(32,26,18,12)
    def scoop(p,a,v):
        x,y,z=p
        front=max(0,cos(a))
        k=smooth((y-1334)/49)*smooth((1416-y)/28)
        return (x,y-(5+17*front*front)*k,z+13*front*k)
    rings("skin",torso,[collar,(1398,55,52,0,5),(1423,49,51,0,2),
          (1470,46,50,0,4),(1505,50,53,0,9)],segments,warp=scoop)
    rings("denim",torso,[(788,125,71),(835,170,97),(911,162,105),(978,142,96)],N(24,20,14,10))
    def rib(p,a,v):
        x,y,z=p
        f=G(y,0,1030,0,104,1)
        if y>=1334:return scoop(p,a,v)
        return (x+4*f*sin(a*8+y*.03),y+4*f*sin(3*a+y*.015),z+4*f*sin(a*7+y*.03))
    rings("cream",torso,[(862,177,123,0,-4),(876,175,126,0,-4),(911,173,126,0,-6),(949,161,117),(987,154,113),
        (1021,144,105),(1063,147,109),(1104,146,110),(1161,157,118,0,5),
        (1229,167,123,0,10),(1283,178,112,0,8),(1334,197,90,0,4),(1360,167,78),
        (1372,143,68),(1378,109,65),(1381,93,65),(1387,85,66),
        (1390,77,63,0,2),collar],segments,warp=rib)
    for s,l in SIDES:
        arm(s,l);leg(s,l)
    apron()
