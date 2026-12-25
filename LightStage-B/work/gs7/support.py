"""Smooth compact angular interpolation, with joint azimuth/elevation confidence in unsupported views."""
import numpy as np
def weights(phi,el,k,g=.65,margin=.30,top=12,sigma=1.84):
    d=(phi-k[:,0]+180.)%360.-180.
    r=d*d+((el-k[:,1])*g)**2
    order=np.argsort(r)
    nearest=r[order[0]]
    rate=-.5/(sigma**2+margin*nearest)
    floor=np.exp(rate*(r[order[top]]-nearest)) if top<len(order) else 0.
    ix=order[:top]; wt=np.maximum(0.,np.exp(rate*(r[ix]-nearest))-floor)
    if wt.sum()<1.e-9:wt[:]=1.
    take=wt>1.e-5
    wt=wt[take]
    return ix[take],wt/wt.sum()
def predict_smooth(v,k,coef,**opts):
    from finer import combine
    i,w=weights(v.phi,v.el,k,**opts)
    return combine(coef,i,w)
