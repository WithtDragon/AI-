from measure import *
def chart(sh,p,idx,w,h,az=0,mode='label'):
    u,v=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h)
    if mode=='label':
        t=(u-.5)*2.24+np.deg2rad(az)
        xyz=np.stack([sh[0]*np.sin(t),-sh[1]*np.cos(t),2.45-v*7.],-1)
    else:
        a=np.deg2rad(degrees(p)[0])
        x=(u-.5)*2.4
        xyz=np.stack([np.cos(a)*x,np.sin(a)*x,3.25-8.4*v],-1)
    uv=proj(xyz,p).astype(np.float32)
    return cv.remap(imload(idx),uv,None,cv.INTER_CUBIC)
if __name__=='__main__':
    sh,P,H=init('fit5.json')
    for ids,az,fn in [([0,2540,1227,1173],0,'frontuv'),([330,480,516,552],180,'backuv')]:
        charts=[chart(sh,P[j],j,320,1120,az) for j in ids]
        cv.imwrite(str(root/(fn+'.png')),np.hstack(charts))
    charts=[]
    for j in [1227,78,168,360,552,852,1026,1095]:
        im=chart(sh,P[j],j,240,840,mode='tube')
        for z in np.arange(-5.,3.5,.5):
            y=round(100*(3.25-z))
            cv.line(im,(0,y),(5,y),(220,210,60),1)
            cv.line(im,(234,y),(239,y),(220,210,60),1)
            if round(z)==z:cv.putText(im,str(int(z)),(2,y-4),0,.34,(220,210,60),1,cv.LINE_AA)
        for x in np.arange(-1,1.1,.2):
            col=round(120+x*100)
            cv.line(im,(col,828),(col,839),(120,203,222),1)
        cv.putText(im,str(j),(3,18),0,.53,(52,208,250),1,cv.LINE_AA)
        charts.append(im)
    cv.imwrite(str(root/'dip.png'),np.hstack(charts))
