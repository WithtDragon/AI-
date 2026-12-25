"""UV mapping of this job's photos to the deformed network surface.
The mapped texture includes capture illumination. It is never used as a PBR
reflectance estimate. UV seams duplicate vertices only in the textured GLB.
"""
from local_env import *
from reconstruct import rshape,ease,interp,cv,np,trimesh,Image
def atlas(views,detail,size):
    h,w=size
    shot=np.zeros((h,w,3),np.float32)
    rows=[]
    t0=(np.arange(h)+.5)/h
    angle=((np.arange(w)+.5)/w-.5)*2*np.pi
    cut=detail['network_shoulder'];ax,ay=detail['fitted_axes']
    theta_ratio=np.where(t0<cut,1.,ay/ax)
    # A sin-weighted view is sharpest near the center of its observed zone.
    for v in views.values():
        x=np.sin(angle-v.a)
        cos0=np.cos(angle-v.a)
        cosN=(np.maximum(0.,cos0)**(4.5 if v.k%2==0 else 6.))
        tv=np.where(t0<cut,t0*max(.03,v.jump)/cut,v.jump+(t0-cut)*(1.-v.jump)/(1.-cut))
        tv=tv.clip(.008,.992)
        x2,t2=np.meshgrid(np.linspace(-.72,.72,48),tv)
        base=v.sample(x2,t2)[:,:,:3]
        rows.append(np.percentile(base,43,axis=1))
        if v is next(iter(views.values())):weights=np.zeros(w)
        weights+=cosN
        for start in range(0,h,200):
            xx,u=np.meshgrid(x.clip(-.965,.965),tv[start:start+200])
            col=v.sample(xx,u)[:,:,:3]
            shot[start:start+200]+=np.float32(col*cosN[None,:,None])
    from scipy.ndimage import gaussian_filter1d
    neutral=gaussian_filter1d(np.median(rows,axis=0),max(2,h*.007),axis=0)
    weight=ease(weights/.026)[None,:,None]
    fade=ease(t0/.018)*ease((1-t0)/.021)
    mix=fade[:,None,None]*weight
    tile=shot/np.maximum(1.e-5,weights)[None,:,None]*mix+neutral[:,None,:]*(1.-mix)
    return Image.fromarray(np.uint8(np.clip(tile,0.,255.)))
def bake(mesh,views,detail,folder):
    height=int(np.clip(max(v.height for v in views.values())*1.29,1024,2368))
    height=(height//32)*32;width=int(np.ceil(height*.74/32)*32)
    texture=atlas(views,detail,(height,width))
    texture.save(folder/'photo-uv.png')
    vertices=np.array(mesh.vertices)
    v=rshape(vertices)[0]
    t=(5.-v[:,1])*.1
    ax,ay=detail['fitted_axes'];cut=detail['network_shoulder']
    change=ease((t-cut+.02)/.043)
    theta=np.arctan2(v[:,0]/(1.+(ax-1.)*change),v[:,2]/(1.+(ay-1.)*change))
    u=theta/(2*np.pi)+.5
    uv=np.stack([u,1.-t],1)
    faces=np.array(mesh.faces,dtype=np.int64)
    uf=u[faces]
    seam=np.ptp(uf,axis=1)>.51
    masks=seam[:,None]&(uf<.5)
    shifted,idx=np.unique(faces[masks],return_inverse=True)
    faces[masks]=len(vertices)+idx.ravel()
    actual=np.r_[np.arange(len(vertices)),shifted]
    uv=np.r_[uv,uv[shifted]+[1.,0.]]
    mtl=trimesh.visual.material.PBRMaterial(name='Observed photo / baked light',baseColorTexture=texture,metallicFactor=0.,roughnessFactor=.68,doubleSided=True)
    visual=trimesh.visual.texture.TextureVisuals(uv=uv,material=mtl)
    return trimesh.Trimesh(vertices=vertices[actual],faces=faces,vertex_normals=mesh.vertex_normals[actual],visual=visual,process=False)
