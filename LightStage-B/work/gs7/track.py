from base import *
def blob(im):
    b,g,r=cv.split(im.astype('int16'))
    cap=((b-r>66)&(g-r>58)&(g>107)&(b>125)&(b-g>-29)&(b-g<47)).astype('uint8')
    cap[535:]=0
    cup=cv.morphologyEx(cap,cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(9,13)))
    n,lab,stats,cent=cv.connectedComponentsWithStats(cup)
    if n<2:return [0]*11
    x,y,w,h,count=stats[1:][np.argmax(stats[1:,4]*np.exp(-((cent[1:,0]-320)/200)**2))]
    # lower part
    bot=((g-r>38)&(b-r>27)&(g>60)&(b-g>-47)&(b-g<45)).astype('uint8')
    bot[:705]=0
    bot=cv.morphologyEx(bot,cv.MORPH_CLOSE,cv.getStructuringElement(cv.MORPH_ELLIPSE,(15,13)))
    n,lab,stats,cent=cv.connectedComponentsWithStats(bot)
    if n<2:return [x,y,w,h,count]+[0]*6
    k=1+np.argmax(stats[1:,4]*np.exp(-((cent[1:,0]-(x+w/2))/160)**2))
    l,t,u,v,c=stats[k]
    jj=np.where(lab[max(t,t+v-48):t+v]==k)[1]
    xc=np.median(jj) if len(jj) else l+u/2
    return [int(a) for a in [x,y,w,h,count,l,t+v,u,v,c,xc]]
if __name__=='__main__':
    for clip,num in [('chair',1239),('frames',1055)]:
        found={}
        for i in range(0,num,3):
            im=read(i,clip); a=blob(im)
            found[i]=a
            if i%30==0:print(i,*a,flush=True)
        writej(root/(clip+'_track.json'),found)
