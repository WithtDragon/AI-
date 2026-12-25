"""Single-user, loopback-only desktop bridge. No external inference or telemetry."""
from local_env import *
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import threading,webbrowser,time,secrets,subprocess,base64,tempfile,shutil,hashlib,argparse
from verify_mv import verify
from capture_bridge import load_capture, LIMIT as CAPTURE_LIMIT
ROOT=BASE.parents[1]
OUT=ROOT/'outputs'/'GS7'/'builds'
SECRET=secrets.token_urlsafe(25)
PREFIX='/'+SECRET+'/'
LOCK=threading.RLock()
SESSION_JOBS=set()
STATE={'phase':'loading','caption':'正在校验本地模型','value':0}
active=None
MAX=65*1024*1024
ASSETS={'Preview.html':'text/html; charset=utf-8','Optical.html':'text/html; charset=utf-8',
        'Photo_color.glb':'model/gltf-binary','Hunyuan_raw.glb':'model/gltf-binary',
        'geometry.json':'application/json','finish.json':'application/json',
        'materials/bottle.json':'application/json','LightStage_Auto.blend':'application/octet-stream'}
ASSETS.update({'input/'+k+'.png':'image/png' for k in DIRECTIONS})
def change(**kw):
    with LOCK:STATE.update(kw)
def init():
    try:
        OUT.mkdir(parents=True,exist_ok=True)
        verify()
        from cut import SEG_SHA
        with (BASE/'models/segment.onnx').open('rb') as f:
            if hashlib.file_digest(f,'sha256').hexdigest()!=SEG_SHA:raise ValueError('分割权重校验失败')
        change(phase='ready',caption='模型已就绪',value=0)
    except Exception as e:change(phase='unavailable',caption='启动失败。请检查权重、依赖和目录。'+str(e)[-150:])
def launch(script,args,job,logname):
    global active
    log=job/(logname+'.txt')
    with log.open('wb') as f:
        active=subprocess.Popen([sys.executable,'-B','-u','-X','utf8',str(BASE/script),*map(str,args)],stdin=subprocess.DEVNULL,stdout=f,stderr=subprocess.STDOUT,cwd=ROOT,
             creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        result=active.wait()
        active=None
    if result:
        lines=log.read_text('utf8','replace').strip().splitlines()
        msg=lines[-1][:250] if lines else '子进程提前退出。'
        if 'out of memory' in str(lines[-9:]).lower():msg='显存不足。请关闭正在使用显卡的程序后再试。'
        raise RuntimeError(msg)
def guarded(fn,*args):
    try:fn(*args)
    except Exception as e:
        import traceback;traceback.print_exc()
        change(phase='error',caption=str(e)[:250],value=0)
def worker(fn,*args):
    threading.Thread(target=guarded,args=(fn,*args),daemon=True).start()
def prepare(job,photos,mode,auto,quality):
    with tempfile.TemporaryDirectory(prefix='upload-',dir=job) as d:
        for k,x in photos.items():(Path(d)/(k+'.png')).write_bytes(x)
        photos.clear()
        launch('cut.py',[d,job/'input','--mode',mode],job,'foreground')
    info=json.loads((job/'input'/'mask-info.json').read_bytes())
    problem=[k for k,r in info.items() if r['border'] or r['fraction']<.013]
    rejected=json.loads((job/'input'/'rejected.json').read_bytes())
    for k,r in info.items():
        x,y,w,h=r['box']
        if mode=='bottle' and k!='front' and abs(w/h-info['front']['box'][2]/info['front']['box'][3])>.29 and k not in problem:problem.append(k)
    keys=list(info)
    change(masks=info,problem=problem+list(rejected),rejected=rejected)
    problem+=list(rejected)
    if auto and not problem:
        generate(job,keys,mode,quality)
    else:
        change(phase='masks',caption='请检查轮廓，取消有问题的角度' if problem else '准备好后开始建模',value=.15)
def generate(job,keys,mode,quality):
    change(phase='generate',caption='正在载入混元',views=keys,value=.15,quality=quality)
    steps,res={'normal':(32,320),'fine':(42,384)}[quality]
    launch('make_shape.py',[job/'input',job,'--steps',steps,'--resolution',res,'--views',*keys,'--verified'],job,'inference')
    change(phase='finish',caption='正在投色、拟合轮廓和检查网格',value=.94)
    launch('reconstruct.py',[job/'input',job,'--mode',mode],job,'finish')
    summary=json.loads((job/'geometry.json').read_bytes())
    report=json.loads((job/'finish.json').read_bytes())
    if report.get('optical'):
        change(phase='finish',caption='正在创建可编辑的 Blender 分件场景',value=.985)
        from auto_blend import build
        report=build(job)
    for name in ['Preview.html','Photo_color.glb','Hunyuan_raw.glb']:
        if not (job/name).is_file():raise ValueError('输出不完整，请查看日志。')
    elapsed=round(time.monotonic()-STATE['began'],2)
    if report.get('blend'):print('Blender scene:',job/'LightStage_Auto.blend',flush=True)
    write_json(job/'run.json',dict(job=job.name,stage_seconds=elapsed,model_seconds=summary['elapsed'],views=keys,mode=mode,
              quality=quality,pipeline='Hunyuan3D-2mv, local, no external image transfer',inputs={k:hashlib.sha256((job/'input'/(k+'.png')).read_bytes()).hexdigest() for k in keys}))
    change(phase='done',caption='建模已完成',value=1.,summary=summary,report=report,total=elapsed)
def snapshot():
    with LOCK:s=STATE.copy()
    if s['phase']=='generate':
        try:
            p=json.loads((OUT/s['job']/'progress.json').read_bytes())
            s['value']=.15+.78*float(p['value'])
            titles={'verify':'检查模型文件','load':'载入解码器','vision':'读取拍摄视角','shape':'载入形状模型','sample':'混元生成三维形状','decode':'求解形状表面','export':'导出原始网格','assembled':'检查网格'}
            s['caption']=titles.get(p['stage'],'正在建模')
        except (OSError,KeyError,ValueError):pass
    if s.get('began'):s['seconds']=round(time.monotonic()-s['began'],1)
    return s
def submit(route,data):
    with LOCK:
        phase=STATE['phase']
        if route=='prepare':
            if phase not in ('ready','masks','done','error'):raise ValueError('另一个任务正在运行，请等待完成。')
            mode=data.get('mode')
            quality=data.get('quality','normal')
            if mode not in ('bottle','auto') or quality not in ('normal','fine'):raise ValueError('选项无效。')
            photos=data.get('photos',{})
            if not isinstance(photos,dict) or 'front' not in photos or any(k not in DIRECTIONS for k in photos):raise ValueError('请添加正面照片。')
            decoded={}
            for k,v in photos.items():
                if not isinstance(v,str) or not 12<len(v)<24*1024*1024:raise ValueError('照片过大，请缩小后再试。')
                x=base64.b64decode(v,validate=True)
                if not x.startswith((b'\xff\xd8\xff',b'\x89PNG\r\n\x1a\n',b'RIFF',b'BM')):raise ValueError('需要 JPEG、PNG、BMP 或 WebP 照片。')
                decoded[k]=x
            if shutil.disk_usage(OUT).free<400*1024**2:raise ValueError('请至少预留 400 MB 空间。')
            name=time.strftime('%Y%m%d_%H%M%S')+'_'+secrets.token_hex(3)
            folder=OUT/name;folder.mkdir();SESSION_JOBS.add(name)
            STATE.clear();STATE.update(job=name,phase='prepare',began=time.monotonic(),caption='检测照片中的主体',value=.04,mode=mode,quality=quality)
            worker(prepare,folder,decoded,mode,data.get('auto') is True,quality)
        elif route=='infer':
            if phase!='masks' or data.get('job')!=STATE.get('job'):raise ValueError('当前没有待确认的照片。')
            keys=data.get('views',[])
            if not isinstance(keys,list) or 'front' not in keys or any(not isinstance(k,str) or k not in STATE['masks'] for k in keys):raise ValueError('请保留正面，检查勾选的角度。')
            selected=[k for k in DIRECTIONS if k in keys]
            STATE['phase']='generate';STATE['began']=time.monotonic()
            worker(generate,OUT/STATE['job'],selected,STATE['mode'],STATE['quality'])
        else:raise ValueError('未知操作。')
        return snapshot()
class Bridge(BaseHTTPRequestHandler):
    server_version='LightStage'
    def setup(self):
        super().setup();self.connection.settimeout(60)
    def log_message(self,*arg):pass
    def route(self):
        if self.headers.get('Host')!=self.server.hostport:return None
        if self.headers.get('Sec-Fetch-Site') not in ('same-origin','none',None):return None
        path=urlsplit(self.path).path
        if not path.startswith(PREFIX):return None
        return path[len(PREFIX):]
    def begin(self,mime,size,status=200):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(size))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Security-Policy',"default-src 'none'; connect-src 'self'; img-src 'self' data: blob:; media-src blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'")
        self.end_headers()
    def emit(self,data,status=200):
        b=json.dumps(data,ensure_ascii=False).encode('utf8');self.begin('application/json; charset=utf-8',len(b),status);self.wfile.write(b)
    def sendfile(self,path,mime):
        if not path.is_file():return self.emit({},404)
        with path.open('rb') as f:
            self.begin(mime,path.stat().st_size)
            shutil.copyfileobj(f,self.wfile,512*1024)
    def do_GET(self):
        r=self.route()
        try:
            if r is None:return self.emit({},404)
            if r=='':return self.sendfile(BASE/'index.html','text/html; charset=utf-8')
            if r=='status':return self.emit(snapshot())
            if r=='license':return self.sendfile(BASE/'models/LICENSE','text/plain; charset=utf-8')
            if r in ['app.css','app.js','capture.js']:return self.sendfile(BASE/r,'text/css' if r.endswith('.css') else 'text/javascript; charset=utf-8')
            head,_,asset=r.partition('/')
            if head and head in SESSION_JOBS and asset in ASSETS:return self.sendfile(OUT/head/asset,ASSETS[asset])
            return self.emit({},404)
        except (ConnectionError,TimeoutError):return
    def do_POST(self):
        r=self.route()
        mime='application/zip' if r=='capture' else 'application/json'
        if r not in ('prepare','infer','capture') or self.headers.get('Origin')!=self.server.origin or self.headers.get_content_type()!=mime:return self.emit({},403)
        try:
            count=int(self.headers.get('Content-Length','-1'))
            if r=='capture':
                if not 1<=count<=CAPTURE_LIMIT:return self.emit({'error':'请使用不超过 48 MiB 的交接包，或解压后逐张添加。'},413)
                return self.emit(load_capture(self.rfile.read(count)))
            if not 2<=count<=MAX:return self.emit({'error':'文件合计过大，请选择分辨率稍小的照片。'},413)
            data=json.loads(self.rfile.read(count))
            if not isinstance(data,dict):raise ValueError('无效请求。')
            return self.emit(submit(r,data))
        except (ValueError,TypeError,OSError) as e:return self.emit({'error':str(e)[:255]},400)
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--open',action='store_true');ap.add_argument('--no-browser',action='store_true')
    ap.add_argument('--check',action='store_true',help='Verify local runtime without opening the browser')
    args=ap.parse_args()
    if args.check:
        init()
        if STATE['phase']!='ready':raise SystemExit(STATE['caption'])
        import torch,onnxruntime,cv2,trimesh
        from auto_blend import blender_path
        if not torch.cuda.is_available():raise SystemExit('CUDA unavailable')
        print('READY',torch.cuda.get_device_name(),onnxruntime.__version__,cv2.__version__,trimesh.__version__,'Blender',blender_path())
        return
    with ThreadingHTTPServer(('127.0.0.1',0),Bridge) as server:
        server.hostport='127.0.0.1:'+str(server.server_port)
        server.origin='http://'+server.hostport
        url=server.origin+PREFIX
        print('LIGHTSTAGE_URL',url,flush=True)
        print('仅本机可访问。建模时请保留此窗口。关闭窗口可退出。\n输出目录',OUT,flush=True)
        worker(init)
        if args.open and not args.no_browser:webbrowser.open(url)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
        finally:
            if active and active.poll() is None:active.terminate()
if __name__=='__main__':main()
