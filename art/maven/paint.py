"""Author an atlas in linear array space from original pigment, fibre and stitch recipes."""
import io
import numpy as np
from PIL import Image
from studio import TILES, ORIGIN

def encode(image,quality):
    b=io.BytesIO()
    image.save(b,"JPEG",quality=quality,subsampling=0,optimize=True)
    return b.getvalue()

def atlas(n):
    total=4*n
    uv=(np.arange(n)+.5)/n
    x,y=np.meshgrid((uv-.035)/.93,(uv-.035)/.93)
    png=[Image.new('RGB',(total,total)) for _ in range(3)]
    rng=np.random.default_rng(2937)
    def noise(size):
        return np.array(Image.fromarray(rng.standard_normal((size,size)).astype(np.float32)).resize((n,n),Image.Resampling.BICUBIC))
    for i,t in enumerate(TILES):
        a=noise(12);b=noise(67);c=noise(n)
        mask=0
        rough=188
        metal=0
        ao=248.+0*x
        height=c*.09
        rgb=np.empty((n,n,3))
        def fill(col):
            rgb[:]=col
        def tint(mask,col):
            m=np.clip(mask,0,1)[...,None]
            rgb[:]=rgb*(1-m)+m*np.array(col)
        def G(x,y,u,v,w,h):
            return np.exp(-((x-u)/w)**2-((y-v)/h)**2)
        if t in ['skin','face']:
            fill([224,165,139]);mask=2*a+2*b+2.2*c
            height=c*.17+.1*b
            rough=155+c*5+6*a
            if t=='skin':
                tint(.23*np.clip((y-.55)/.39,0,1),[143,76,55])
            if t=='face':
                xx=x*180-90;xxa=np.abs(xx);yy=y*240+1450
                tint(.36*G(xxa,yy,41,1542,25,19),[211,95,89])
                tint(.36*G(xxa,yy,2,1535,17,12),[211,121,105])
                tint(.28*G(xxa,yy,0,1507,26,14),[203,108,99])
                tint(.23*G(xxa,yy,0,1493,19,4),[137,74,59])
                tint(.34*G(xxa,yy,31,1567,23,13),[156,80,60])
                tint(.5*G(xxa,yy,31,1578,21,5),[124,65,46])
                tint(.24*G(xxa,yy,29,1560,19,6),[243,161,145])
                tint(.4*G(xxa,yy,35,1595,23,11),[253,206,178])
                tint(.23*G(xxa,yy,35,1549,19,7),[255,218,191])
                tint(.18*G(xxa,yy,0,1550,4,28),[255,221,189])
                tint(.18*G(xxa,yy,48,1518,17,13),[161,102,84])
                tint(.55*G(xxa,yy,9,1528,9,3),[124,60,46])
                rough-=38*G(xxa,yy,0,1537,12,26)
                ao-=34*G(xxa,yy,31,1567,23,13)
                # Match five vertical landmarks on the diffuse study to the hand-sculpted profile.
                # Project only exposed skin. The eyeballs, lid edges and lashes are independent.
                pigment=np.array(Image.open(ORIGIN/'art/maven/complexion.jpg').convert("RGB"))
                pu=629+xx*np.interp(yy,[1459,1506,1530,1568,1620],[5.8,6.5,6.48,6.05,6.27])
                pv=np.interp(yy,[1450,1459,1497,1506,1512,1529,1535,1568,1585,1647,1690],
                             [1252,1191,987,928,886,787,731,521,422,70,0])
                sample=pigment[pv.astype(int),np.clip(pu.astype(int),0,1253)].astype(float)
                edge=np.clip((np.interp(yy,[1450,1475,1490,1540,1591,1623,1647],[9,37,48,58,60,51,29])-xxa)/13,0,1)
                edge*=np.clip((1648-yy)/13,0,1)
                lid=np.clip((np.abs(yy-1568)-3.-4.6*np.maximum(0,1-((xxa-32)/17)**2))/3.,0,1)
                safe=np.maximum(lid,np.clip((np.abs(xxa-32)-15)/4,0,1))
                tint(.87*edge*safe,sample+[17,14,12])
                crease=1578-((xxa-32)/6.3)**2
                tint(.38*G(xxa,yy,32,crease,16,.92),[113,53,36])
                tint(.17*G(xxa,yy,33,1562,12,1.5),[126,67,52])
                tint(.31*G(xxa,yy,32,1573,12,2.3),[114,57,43])
                mask*=1.-.68*edge
                rough-=34*G(xxa,yy,1,1507,20,6)

        elif t=="eye":
            r=np.hypot(x-.5,y-.5)*2
            theta=np.arctan2(y-.5,x-.5)
            fill([83,99,78])
            streak=7*np.sin(123*theta+3*r)+6*np.sin(91*theta-2*r)+14*np.sin(57*theta+6*r)
            tint(.68*G(r,theta,.49,0,.13,8),[138,114,70])
            tint(.78*np.clip(2*y-.75,0,1),[41,45,33])
            mask=(streak+8*a+5*c)*np.clip(3*r-1,0,1)*np.clip(6-6*r,0,1)
            tint(np.clip((r-.8)*6,0,1),[35,36,35])
            tint(np.clip((.46-r)*33,0,1),[19,16,18])
            tint(G(x,y,.325,.69,.092,.091)*2.2,[250,250,246])
            tint(G(x,y,.47,.74,.037,.034)*1.45,[255,255,255])
            tint(G(x,y,.66,.27,.05,.028)*.83,[215,225,203])
            rough=142;height=c*.01
        elif t=="lip":
            fill([236,222,211]);tint(.15*(1-y)**3,[153,98,76])
            mask=-57*np.maximum(0,np.cos(12*np.pi*x))**8-67*(2*x-1)**2
            height=-.5*np.maximum(0,np.cos(10*np.pi*x))**12
            rough=136
        elif t=="hair":
            fill([137,15,23])
            # Fine copper fibres follow the UV direction. Broad highlights
            # come from the curved mesh rather than periodic painted stripes.
            drift=x+.0038*np.sin(y*6+x*13)+.0016*a
            pigment=rng.normal(0,1,n)
            lines=np.interp(drift,uv,pigment)
            height=.22*lines+.06*c
            mask=9.4*lines+2.6*b+2.3*c
            tint(.38*(1-y)**6+.22*y**4+.16*np.maximum(0,a),[76,7,17])
            tint(.13*np.maximum(0,a)+.08*np.maximum(0,b),[217,49,29])
            rough=166+7*height
        elif t=="cream":
            fill([233,219,197])
            u=x*2*np.pi*64
            v=y*2*np.pi*102
            height=.75*np.sin(u)+.5*np.sin(v+np.cos(u*1.5)*1.8)
            mask=8*height+2*a+4*c
            rough=205+5*height
        elif t in ('olive','denim','towel'):
            fill({'olive':[62,72,52],'denim':[35,49,64],'towel':[216,198,172]}[t])
            if t=='towel':
                for line,width in [(.083,.008),(.11,.014),(.133,.006),(.87,.005)]:
                    tint(np.abs(y-line)<width,[96,73,55])
            f=2*np.pi*110
            height=.49*np.sin(f*x)*np.sin(f*y)+.21*np.sin(f*(x+.5*y))+.18*c
            mask=6*height+2.5*a+3*b+3*c
            if t!="towel":
                edge=np.minimum(np.minimum(np.abs(x),np.abs(1-x)),np.minimum(np.abs(y),np.abs(1-y)))
                mask+=13*np.exp(-edge*56)
                stitch=(np.abs(edge-.024)<.0028)&(np.sin((x+y)*2*np.pi*45)>.07)
                mask+=42*stitch
                height+=.8*stitch
            rough=217+3*a
        elif t=="leather":
            fill([109,63,40]);mask=4*a+3*b+3*c+7*np.sin(y*8)
            rough=139+a*14+6*c
            height=.19*b+.18*c
        elif t=="brass":
            fill([242,184,91]);mask=5*a+3*b
            metal=207;rough=113
        elif t=="badge":
            fill([226,184,123]);mask=7*np.sin(270*y+a)+3*b
            edge=np.minimum(np.minimum(x,1-x),np.minimum(y,1-y))
            tint(((edge<.042)|(np.abs(edge-.094)<.012)),[101,61,31])
            rough=180
        elif t=="dark":fill([49,31,24]);mask=a*3
        elif t=="brow":
            fill([108,54,38])
            mask=12*np.sin(312*x-y*14+a)+3*b
            tint(y*.39,[164,86,61])
        elif t=="white":
            fill([204,195,183]);rough=138
            tint(np.abs(x-.5)**2*2.7,[145,87,76])
            tint(.62*y**3,[123,71,56])
        else:fill([206,119,107]);rough=119
        if t=='badge':
            letters=["10001 11011 10101 10001 10001 10001 10001",
                     "01110 10001 10001 11111 10001 10001 10001",
                     "10001 10001 10001 10001 10001 01010 00100",
                     "11111 10000 10000 11110 10000 10000 11111",
                     "10001 11001 11001 10101 10011 10011 10001"]
            for j,letter in enumerate(letters):
                for k,row in enumerate(letter.split()):
                    for p,char in enumerate(row):
                        if char=="1":
                            x0=.127+.156*j+p*.022
                            y0=.748-k*.078
                            tint((x>=x0)&(x<=x0+.023)&(y<=y0)&(y>=y0-.081),[43,25,16])
        dy,dx=np.gradient(height)
        normal=np.stack((-dx,-dy,np.ones_like(x)*2.3),axis=2)
        normal=127.5+127.5*normal/np.linalg.norm(normal,axis=2)[...,None]
        orm=np.stack([x*0+ao,x*0+rough,x*0+metal],axis=2)
        for dest,arr in zip(png,[rgb+np.array(mask)[...,None],normal,orm]):
            dest.paste(Image.fromarray(np.clip(arr,0,255).astype('uint8')),(n*(i%4),n*(i//4)))
    return [encode(image.transpose(Image.Transpose.FLIP_TOP_BOTTOM),q) for image,q in zip(png,(91,79,85))]
