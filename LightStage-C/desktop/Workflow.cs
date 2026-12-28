using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Linq;
using Microsoft.Web.WebView2.Core;

namespace LightStage {
  internal sealed partial class Studio {
    const int zipLimit=48*1024*1024;
    const string flowPrefix="abc:";
    MemoryStream incoming;
    int expected;
    byte[] accepted;
    bool working;
    System.IO.Stream reply;
    readonly Dictionary<string,byte[]> payloads=new Dictionary<string,byte[]>();
    readonly JavaScriptSerializer json=new JavaScriptSerializer { RecursionLimit=22, MaxJsonLength=350000 };
    static string ProjectRoot(){
      var here=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
      if(here.Parent!=null && here.Parent.Name=="dist" && here.Parent.Parent!=null && here.Parent.Parent.Name=="LightStage-C")
        return here.Parent.Parent.Parent.FullName;
      return here.FullName;
    }
    readonly string root=ProjectRoot();
    string BFile(string sub){return Path.Combine(root,"LightStage-B",sub);}
    string Python(bool gpu){
      string local=BFile(@"work\tgs\Scripts\python.exe");
      if(File.Exists(local))return local;
      if(gpu)return null;
      foreach(string part in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){
        string dir=part.Trim().Trim('"');
        if(!Regex.IsMatch(dir,@"^[A-Za-z]:\\")||dir.IndexOf("WindowsApps",StringComparison.OrdinalIgnoreCase)>=0)continue;
        string p=Path.Combine(dir,"python.exe");
        if(File.Exists(p))return p;
      }
      return null;
    }
    bool HasReaders(){
      return File.Exists(BFile(@"work\auto3d\capture_bridge.py"))&&File.Exists(Path.Combine(root,@"LightStage-A\receive_capture.py"));
    }
    string Capability(){
      if(!File.Exists(Path.Combine(Environment.SystemDirectory,"nvcuda.dll")))return "未检测到 NVIDIA CUDA 驱动，可先使用轮廓草模。";
      if(!HasReaders()||Python(true)==null||!File.Exists(BFile(@"work\auto3d\models\mv.safetensors"))||!File.Exists(BFile(@"work\auto3d\models\segment.onnx")))
        return "未配置 B 的运行环境或权重。请阅读随附说明并在 NVIDIA 电脑完成 Setup.cmd。";
      return "";
    }
    void Report(object obj){Post(flowPrefix+json.Serialize(obj));}
    void WorkflowError(string why){Report(new {kind="error",message=why});}
    void HandleWorkflow(string command){
      try{
        if(command.StartsWith("confirm:")&&reply!=null){
          string keys=command.Substring(8);
          if(!Regex.IsMatch(keys,@"^(cancel|front(,(left|back|right)){0,3})$"))throw new InvalidDataException("请保留正面");
          byte[] data=Encoding.ASCII.GetBytes(keys+"\n");
          reply.Write(data,0,data.Length);reply.Flush();reply=null;return;
        }
        if(working)return;
        if(command=="clear"){incoming=null;accepted=null;payloads.Clear();return;}
        if(command.StartsWith("zip:")){
          if(!Int32.TryParse(command.Substring(4),out expected)||expected<22||expected>zipLimit)throw new InvalidDataException("素材包大小应在 48 MiB 以内");
          incoming=new MemoryStream(expected);
          Post("abc-next");return;
        }
        if(command.StartsWith("chunk:")){
          if(incoming==null||command.Length>524294)throw new InvalidDataException("素材包分块无效");
          byte[] block=Convert.FromBase64String(command.Substring(6));
          if(block.Length==0||incoming.Length+block.Length>expected)throw new InvalidDataException("素材包大小不符");
          incoming.Write(block,0,block.Length);
          if(incoming.Length<expected){Post("abc-next");return;}
          byte[] raw=incoming.GetBuffer();incoming.Dispose();incoming=null;
          Pipeline(raw,null);return;
        }
        if(Regex.IsMatch(command,@"^model (left|right|skip) (auto|bottle) (normal|fine)$")){
          string reason=Capability();
          if(reason!="")throw new InvalidOperationException(reason);
          if(accepted==null)throw new InvalidOperationException("请先交接素材");
          Pipeline(accepted,command);return;
        }
        throw new InvalidDataException("交接状态异常，请重试");
      }catch(Exception e){incoming=null;WorkflowError(e.Message);}
    }
    // Only the fixed V2 capture entry names are accepted. An archive cannot
    // name a disk file. Cap both compressed and expanded bytes.
    static Dictionary<string,byte[]> Unpack(byte[] data){
      var parts=new Dictionary<string,byte[]>();
      using(var z=new ZipArchive(new MemoryStream(data,false),ZipArchiveMode.Read)){
        if(z.Entries.Count<2||z.Entries.Count>5)throw new InvalidDataException("请使用拍摄助手直接导出的素材包");
        long left=zipLimit;
        foreach(var e in z.Entries){
          string n=e.FullName;
          if((n!="capture.json"&&!Regex.IsMatch(n,@"\Aimages/view_[0-9]{2}_(front|back|top|side|oblique)\.(jpg|png)\z"))||
             parts.ContainsKey(n)||e.Length<1||e.Length>left||(n=="capture.json"&&e.Length>200000))throw new InvalidDataException("素材包目录或文件大小不符合约定");
          left-=e.Length;
          var buf=new byte[(int)e.Length];
          using(var f=e.Open()){
            int pos=0;
            while(pos<buf.Length){int k=f.Read(buf,pos,buf.Length-pos);if(k<=0)throw new InvalidDataException("素材内容缺失");pos+=k;}
            if(f.ReadByte()!=-1)throw new InvalidDataException("素材大小不符");
          }
          if(n!="capture.json"&&(buf.Length<8||(n.EndsWith(".jpg")?buf[0]!=255||buf[1]!=216||buf[2]!=255:
            !buf.Take(8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10}))))throw new InvalidDataException("素材图片格式无效");
          parts[n]=buf;
        }
      }
      if(!parts.ContainsKey("capture.json"))throw new InvalidDataException("缺少 capture.json");
      return parts;
    }
    bool ServeFlow(CoreWebView2Environment env,CoreWebView2WebResourceRequestedEventArgs e){
      const string prefix=Origin+"pipeline/";
      string uri=e.Request.Uri;
      if(!uri.StartsWith(prefix,StringComparison.Ordinal))return false;
      string key=uri.Substring(prefix.Length);
      byte[] data;
      if(e.Request.Method=="GET"&&payloads.TryGetValue(key,out data)){
        e.Response=env.CreateWebResourceResponse(new MemoryStream(data,false),200,"OK","Content-Type: application/octet-stream\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
      }else e.Response=env.CreateWebResourceResponse(null,404,"Not Found","Cache-Control: no-store");
      return true;
    }
    static byte[] ReadLimited(string path,int cap){
      var f=new FileInfo(path);
      if(!f.Exists||f.Length<10||f.Length>cap)throw new InvalidDataException("模型结果缺失或过大，请检查 B 任务目录");
      return File.ReadAllBytes(path);
    }
    string JobPath(string id){
      if(!Regex.IsMatch(id,@"\A\d{8}_\d{6}_[a-f0-9]{6}\z"))throw new InvalidDataException("无效的 B 任务编号");
      return Path.Combine(BFile(@"outputs\GS7\builds"),id);
    }
    async void Pipeline(byte[] data,string cmd){
      working=true;
      try{
        if(cmd==null){
          var parts=await Task.Run(()=>Unpack(data));
          var meta=json.DeserializeObject(new UTF8Encoding(false,true).GetString(parts["capture.json"]));
          parts.Remove("capture.json");
          string receipt=null;
          if(HasReaders()&&Python(false)!=null)receipt=await Task.Run(()=>Worker(data,"read skip auto normal",false));
          accepted=data;payloads.Clear();
          foreach(var kv in parts)payloads[kv.Key]=kv.Value;
          Report(new {kind="capture",meta=meta,paths=parts.Keys.ToArray(),receipt=receipt==null?null:json.DeserializeObject(receipt),reason=Capability()});
        }else{
          string line=await Task.Run(()=>Worker(data,cmd,true));
          var result=json.Deserialize<Dictionary<string,object>>(line);
          if((string)result["kind"]=="model"){
            string dir=JobPath((string)result["job"]);
            payloads["output.glb"]=await Task.Run(()=>ReadLimited(Path.Combine(dir,"Photo_color.glb"),134217728));
          }
          Report(result);
        }
      }catch(Exception e){WorkflowError(e.Message);}
      finally{working=false;reply=null;}
    }
    string Worker(byte[] raw,string cmd,bool gpu){
      // Python reads a fixed, embedded program. No file path, user label,
      // manifest or image is interpolated into the command line.
      string encoded;
      using(var src=Assembly.GetExecutingAssembly().GetManifestResourceStream("LightStage.Pipeline"))
      using(var b=new MemoryStream()){src.CopyTo(b);encoded=Convert.ToBase64String(b.ToArray());}
      var info=new ProcessStartInfo{
        FileName=Python(gpu),WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,
        Arguments="-I -B -X utf8 -u -c \"import base64;exec(base64.b64decode('"+encoded+"'))\" "+cmd,
        RedirectStandardInput=true,RedirectStandardError=true,RedirectStandardOutput=true,
        StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
      };
      using(var child=Process.Start(info)){
        var errors=child.StandardError.ReadToEndAsync();
        var stdin=child.StandardInput.BaseStream;
        byte[] size=BitConverter.GetBytes(raw.Length);
        stdin.Write(size,0,size.Length);stdin.Write(raw,0,raw.Length);stdin.Flush();
        string result=null,line;
        var parser=new JavaScriptSerializer();
        while((line=child.StandardOutput.ReadLine())!=null){
          if(!line.StartsWith("LS7|",StringComparison.Ordinal))continue;
          string body=line.Substring(4);
          var evt=parser.Deserialize<Dictionary<string,object>>(body);
          string kind=(string)evt["kind"];
          if(kind=="stage"){BeginInvoke((Action)(()=>Post(flowPrefix+body)));continue;}
          if(kind=="masks"){
            string job=JobPath((string)evt["job"]);
            var masks=new Dictionary<string,byte[]>();
            foreach(string key in new[]{"front","left","back","right"}){
              string file=Path.Combine(job,"input",key+".png");
              if(File.Exists(file))masks["mask-"+key]=ReadLimited(file,32*1024*1024);
            }
            Invoke((Action)(()=>{reply=stdin;foreach(var item in masks)payloads[item.Key]=item.Value;Post(flowPrefix+body);}));
            continue;
          }
          result=body;
        }
        child.WaitForExit();
        if(result==null)throw new InvalidDataException("未收到 B 的响应。请检查本机 Python 3.10+ 和 B 环境。"+new string(errors.Result.Trim().Split('\n').Last().Take(120).ToArray()));
        var final=parser.Deserialize<Dictionary<string,object>>(result);
        if((string)final["kind"]=="error")throw new InvalidDataException((string)final["message"]);
        if(child.ExitCode!=0||(gpu?!new[]{"model","cancel"}.Contains((string)final["kind"]):(string)final["kind"]!="checked"))
          throw new InvalidDataException("B 未完成本次任务");
        return result;
      }
    }
  }
}
