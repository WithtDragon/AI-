"""Estimate two curved printing layers in the bottle UV coordinate system from calibrated product views.
No generated artwork or retyped characters. Hand selected support polygons reject reflections and through-print."""
from survey import *
from scipy.ndimage import gaussian_filter
from pathlib import Path
outdir=root/'studio';outdir.mkdir(exist_ok=True)
N=2;W,H=320*N,1120*N
y,x=np.mgrid[:H,:W].astype(np.float32)/N
sh,P,held=init('fit5.json')
def clip(v):return np.clip(v,0.,1.)
def ss(v):
    t=clip(v);return t*t*(3-2*t)
def blur(u,r):return cv.GaussianBlur(u,(0,0),N*r)
def box(x1,y1,x2,y2,feather=2.):
    return ss(np.minimum(np.minimum(x-x1,x2-x),np.minimum(y-y1,y2-y))/feather+.5)
def oval(cx,cy,rx,ry,feather=2.):
    return ss((1.-np.hypot((x-cx)/rx,(y-cy)/ry))*min(rx,ry)/feather+.5)
def poly(pts,r=1.1):
    a=np.zeros((H,W),np.float32)
    cv.fillPoly(a,[np.int32(np.array(pts)*N)],1.)
    return blur(a,r)
def kernel(size):
    a=int(round(size*N));return cv.getStructuringElement(cv.MORPH_ELLIPSE,(2*a+1,2*a+1))
def signal(a,r=5.):
    # Estimate local unprinted substrate for dark or light scattering, without creating text.
    z=cv.morphologyEx(a,cv.MORPH_OPEN,kernel(r))
    return a-blur(z,.9)
def img(i,az):
    assert i not in held
    return np.ascontiguousarray(chart(sh,P[i],i,W,H,az)[:,:,::-1]).astype(np.float32)
def combine(old,rgb,w):
    w=clip(w)[:,:,None].astype('float32')
    olda=old[:,:,3:]
    alpha=w+olda*(1-w)
    c=(old[:,:,:3]*olda*(1-w)+np.float32(rgb)*w)/np.maximum(alpha,1e-6)
    old[:,:,:3]=c; old[:,:,3:]=alpha
def store_map(tex,name):
    c=tex[:,:,:3].clip(0,255).astype('uint8')
    a=tex[:,:,3]
    a=blur(clip(a),.22)
    for i in range(6):
        missing=np.max(c,axis=2)<1
        c[missing]=cv.dilate(c,np.ones((3,3),np.uint8))[missing]
    cv.imwrite(str(outdir/(name+'.png')),np.dstack([c[:,:,::-1],np.round(255*a).astype('uint8')]),[cv.IMWRITE_PNG_COMPRESSION,7])
    t=np.dstack([np.full_like(a,46),np.full_like(a,57),np.full_like(a,59)])
    show=(c*a[:,:,None]+t*(1-a[:,:,None])).clip(0,255).astype('uint8')
    cv.imwrite(str(outdir/(name+'-proof.png')),cv.resize(show[:,:,::-1],(400,1400),interpolation=cv.INTER_AREA))
def front():
    t=np.zeros((H,W,4),np.float32)
    rgb=img(1227,0);a=img(2540,0);old=img(0,0)
    r,g,b=np.moveaxis(rgb,2,0)
    ar,ag,ab=np.moveaxis(a,2,0)
    # Top wordmark and insect emblem from the less foreshortened, elevated take.
    msg=box(77,95,246,124)*np.maximum(box(77,95,144,124),box(188,95,246,124))
    glyph=signal(ar,4.)
    combine(t,[224,233,231],np.maximum(clip((glyph-6)/55),clip((signal(r,4.2)-9)/64))*msg)
    badge=oval(163,107,17,19,2)
    combine(t,a*np.float32([1.24,1.01,.97]),badge)
    crest=oval(163,196,45,52)
    combine(t,a*np.float32([1.15,1.,.99]),ss((ar-103)/62)*crest*poly([(155,144),(178,144),(189,164),(212,188),(208,214),(190,223),(181,245),(143,246),(134,225),(116,214),(114,181),(132,168)],1.))
    wing=poly([(163,272),(181,274),(196,237),(206,239),(225,263),(229,307),(246,320),(233,337),(211,331),(212,349),(193,338),(180,311),(162,283)],1.2)
    combine(t,[226,237,233],np.maximum(clip((signal(ar,5.6)-6)/59),ss((ar-129)/58))*wing)
    # Botanical ink is chromatically stable when illumination through the bottle changes.
    leaves=poly([(67,402),(106,415),(112,375),(141,366),(145,413),(167,405),(171,460),(129,483),(102,520),(139,596),(126,660),(96,672),(57,640),(67,556),(76,516),(59,496),(55,466)],2.)
    leaves*=1-box(140,319,186,660,8.)
    leaves=np.maximum(leaves,poly([(200,369),(226,378),(264,398),(272,463),(231,486),(244,527),(241,591),(206,673),(172,671),(188,594),(216,548),(210,462),(187,445)],2.))
    green=ag-(ar*.60+ab*.40)
    leaf=clip((green-33)*.04)*clip((111-ar)*.035)*clip((ag-ab-10)/14)
    green2=clip(((g-r)*.7+(g-b)*.3-35)/20)*clip((g-b-5)/10)
    leaf=leaf*.91+green2*.09
    ink=np.stack([28+ar*.28,62+ag*.34,42+ab*.33],2)
    combine(t,ink,leaf*leaves)
    for cx,cy,rx,ry in [(90,423,25,28),(74,481,23,25),(113,563,27,28),(223,532,33,37),(240,406,21,22),(251,449,17,18)]:
        region=oval(cx,cy,rx,ry,4.)
        m=ss((ar-96)/43.)
        if cx in [90,74]:m=ss((r-82)/48.)
        local=np.stack([173+ar*.28,182+ar*.25,178+ar*.24],2)
        combine(t,local,m*region)
    # Estimate per-character coverage from the white-ink channel.
    zone=box(139,326,187,659,3.)
    line=clip((signal(r,5.1)-20.)/78.)
    conf=clip((signal(ar,5.1)-20)/82)
    combine(t,[243,245,239],zone*line*(1.-.68*box(136,522,191,534)))
    # Lower printing is identified on the larger stable flower clusters and blue fruit only.
    bed=poly([(58,678),(96,652),(132,656),(150,679),(172,663),(205,669),(246,706),(256,763),(241,788),(194,828),(156,840),(140,859),(99,871),(61,850),(36,818),(39,760),(64,737),(59,700)],2.)
    layer=ss((r-63)/50.)*bed
    hue=rgb*np.float32([1.195,1.024,1.007])
    hue[:,:,0]+=12.
    combine(t,hue,layer)
    fruit=oval(188,854,48,51,3.)*clip((b-g-9.)/23.)*clip((b-111)/52.)
    bright=rgb*np.float32([1.05,.97,1.03])
    combine(t,bright,fruit)
    # Dark leaves and stems under the nameplate use the other exposure to reject chair color.
    sprig=poly([(107,861),(176,854),(220,876),(244,914),(275,951),(246,1006),(165,1030),(90,1005),(93,950)],2.)
    sr,sg,sb=np.moveaxis(old,2,0)
    combine(t,np.stack([sr*.66+22,sg*.85+37,sb*.65+28],2),sprig*clip((63-sr)/28.)*clip((sg-sb+4)/8))
    berry=oval(95,968,32,39,3.)+oval(230,940,23,24,3.)
    combine(t,bright,ss((b-g-8.)/15.)*berry)
    stripe=np.maximum(box(81,892,227,924,3),np.maximum(oval(81,908,16,16),oval(227,908,16,16)))
    combine(t,hue,stripe*ss((r-49)/45))
    store_map(t,'front')
def back():
    t=np.zeros((H,W,4),np.float32)
    a=img(426,180);b=img(552,180);c=img(540,180);d=img(396,180)
    # The head and QR / code blocks have black ink, the body has positive white microprint.
    r=a[:,:,0]
    black=signal(-a[:,:,1],5.2)
    combine(t,[33,42,45],clip((black-11)/38)*(box(58,74,136,108)+box(89,113,252,171)))
    diamond=poly([(141,182),(166,168),(190,186),(165,204)],.7)
    combine(t,a*np.float32([1.15,1.03,1.02]),diamond)
    bands=box(54,203,248,686,8.)*(1-box(181,640,270,699))
    bands=np.maximum(bands,box(50,797,232,1014,11.))
    high=[]
    for src in [b,c,a,d]:
        gray=src[:,:,0]*.60+src[:,:,1]*.40
        high.append(clip((signal(gray,4.2)-7.)/43.))
    # Pick the camera closest to the local tangent. No OCR or upsampling network.
    w1=ss((x-76)/57.)
    w2=ss((x-112)/34.)
    body=(high[0]*(1-w1)+high[1]*w1)*(1-w2)+high[2]*w2
    body=np.maximum(body,high[1]*box(52,644,171,694))
    body=np.maximum(body,high[3]*.42*box(90,206,248,1006))
    combine(t,[220,233,227],body*bands*.94)
    qr=poly([(57,709),(143,705),(144,801),(59,806)],.9)
    code=poly([(187,648),(270,643),(271,831),(190,836)],1.)
    grayqr=clip((b[:,:,1]-60.)/135.)[:,:,None]
    graybr=clip((a[:,:,1]-85.)/103.)[:,:,None]
    combine(t,31+192*grayqr,qr)
    combine(t,25+196*graybr,code)
    store_map(t,'back')
if __name__=='__main__':
    front();back()
    print('Surface UV layouts',W,H,'pixels',flush=True)
