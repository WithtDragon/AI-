using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace LightStage {
  internal sealed partial class Studio {
    const string SampleBase = "https://sample.lightstage.invalid/";
    const string SampleZipRoot = "AI--lightstage-b-modeling-3dgs/LightStage-B/demo/";
    // Pinned to WithtDragon/AI- b9fe369. Never trust a manifest supplied by
    // the selected folder or ZIP. Entry 0 is index.html, followed by data-01..12.
    static readonly int[] SampleLengths = {
      2386819,15346200,13383470,16777416,16777416,16777419,16777420,
      16777420,16777420,16777420,16777420,15077256,13807404
    };
    static readonly string[] SampleHashes = {
      "7e99013003915132bd958fd99b4f5f76440606fa473122e324779ad6b0e84f26",
      "9463af861f5ab79785fa97b3031127d5f0fd2ebdcbe865d3132cffbe8882489f",
      "7a9e45d3e47fa658e22c1aa99618871a034fe56c6858e09a7dcfe968b2cfb4fe",
      "896f87058df107456dd3d4136e31fef8c29cafd38d34bf7f91ad3e5172fcc685",
      "4e4f4ddce49157bcdf0d821ebf7cf221582bf434b22ea211978d973c8160fa71",
      "303e140ee2e2bfe39e304a2391fde25e3bc4433fb696f337a05b198257dbdfac",
      "5abdcd503944240c23d5986338f40c19ccb48b4a632fafc3f578daa2bdde1b21",
      "482f4a73ad3f2ad35bc82bb495e4e393cb8ca88ca47a7ce4e0750fba9d0f9a74",
      "88af207c0cf9d0211b141ffb67b0815a634c15a7e776da80102c56c6331a9ac3",
      "68eec8464c99043843e56d27d0d031f1369303f39611ba8b1afe6136f783e0aa",
      "22ebefbbc4352bb0468b2d179653aec4a46fe2c6fe77ce0052b9e7b5220f43f2",
      "d12b362ad1837c539fde0088ad35c8a1b899f6c6132a03becd4a8d460ea525be",
      "ce0e08b0bc96b7c5ad833b8e6801e1761b349760ec8c7a331210df170c9e0b9d"
    };
    Dictionary<string,byte[]> sampleFiles;
    bool sampleMounting;
    int sampleGeneration;

    async Task<bool> MountSample(string location){
      if(sampleMounting)throw new InvalidOperationException("样品正在校验，请稍候。");
      sampleMounting=true;
      int generation=++sampleGeneration;
      try{
        var verified=await Task.Run(()=>ReadSample(location));
        if(generation!=sampleGeneration||IsDisposed)return false;
        // Publish atomically. Never re-open a checked file by path when serving.
        sampleFiles=verified;
        return true;
      }finally{sampleMounting=false;}
    }
    void UnmountSample(){sampleGeneration++;sampleFiles=null;}

    static Dictionary<string,byte[]> ReadSample(string location){
      if(String.IsNullOrWhiteSpace(location))throw new ArgumentException("请选择 B 的分支 ZIP 或 demo/index.html。");
      string full=Path.GetFullPath(location);
      if(full.StartsWith(@"\\",StringComparison.Ordinal))throw new IOException("请先将 B 的样品保存到本机磁盘。");
      bool packed=String.Equals(Path.GetExtension(full),".zip",StringComparison.OrdinalIgnoreCase);
      string folder=Path.GetDirectoryName(full);
      if(!packed&&(!String.Equals(Path.GetFileName(full),"index.html",StringComparison.OrdinalIgnoreCase)||
          !String.Equals(Path.GetFileName(folder),"demo",StringComparison.OrdinalIgnoreCase)))
        throw new InvalidDataException("请选择 LightStage-B/demo/index.html 或完整的 B 分支 ZIP。");
      var files=new Dictionary<string,byte[]>(StringComparer.Ordinal);
      using(var zip=packed?ZipFile.OpenRead(full):null)
      using(var sha=SHA256.Create()){
        var entries=new Dictionary<string,ZipArchiveEntry>(StringComparer.Ordinal);
        if(packed)foreach(var e in zip.Entries){
          if(!e.FullName.StartsWith(SampleZipRoot,StringComparison.Ordinal))continue;
          string key=e.FullName.Substring(SampleZipRoot.Length);
          if(key.Contains("\\")||key.Contains("..")||key.StartsWith("/")||entries.ContainsKey(key))
            throw new InvalidDataException("压缩包中的样品路径无效或重复。请重新下载原始分支 ZIP。");
          entries.Add(key,e);
        }
        for(int i=0;i<SampleHashes.Length;i++){
          string key=i==0?"index.html":"assets/data-"+i.ToString("00",CultureInfo.InvariantCulture)+".js";
          string problem="B 样品校验未通过 · "+key+"。请使用 b9fe369 版完整分支，保留原始文件。";
          // Paths originate only from the fixed allowlist. Nothing is extracted.
          var file=new FileInfo(Path.Combine(folder,key));
          ZipArchiveEntry entry=null;
          if(packed){
            if(!entries.TryGetValue(key,out entry)||entry.Length!=SampleLengths[i])throw new InvalidDataException(problem);
          }else if(!file.Exists||file.Length!=SampleLengths[i])throw new InvalidDataException(problem);
          var bytes=new byte[SampleLengths[i]];
          using(Stream input=packed?entry.Open():file.OpenRead()){
            int pos=0;
            while(pos<bytes.Length){
              int n=input.Read(bytes,pos,bytes.Length-pos);
              if(n==0)throw new InvalidDataException(problem);
              pos+=n;
            }
            if(input.ReadByte()!=-1)throw new InvalidDataException(problem);
          }
          string sum=BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","");
          if(!String.Equals(sum,SampleHashes[i],StringComparison.OrdinalIgnoreCase))throw new InvalidDataException(problem);
          files.Add(key,bytes);
        }
      }
      var html=Encoding.UTF8.GetString(files["index.html"]);
      int end=html.LastIndexOf("</body>",StringComparison.OrdinalIgnoreCase);
      using(var resource=Assembly.GetExecutingAssembly().GetManifestResourceStream("LightStage.Bridge")){
        if(resource==null||end<0)throw new InvalidDataException("缺少 B 预览适配资源，请重新构建桌面版。");
        using(var reader=new StreamReader(resource,Encoding.UTF8)){
          files["index.html"]=Encoding.UTF8.GetBytes(html.Insert(end,"<script>\n"+reader.ReadToEnd()+"\n</script>"));
        }
      }
      return files;
    }

    bool ServeSample(CoreWebView2Environment env,CoreWebView2WebResourceRequestedEventArgs e){
      string uri=e.Request.Uri;
      if(!uri.StartsWith(SampleBase,StringComparison.Ordinal))return false;
      string key=uri.Substring(SampleBase.Length);
      if(key.Length==0)key="index.html";
      byte[] bytes;
      var files=sampleFiles;
      if(e.Request.Method!="GET"||files==null||!files.TryGetValue(key,out bytes)){
        e.Response=env.CreateWebResourceResponse(null,404,"Not Found","Cache-Control: no-store");
        return true;
      }
      const string headers="Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Type: ";
      const string policy="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; worker-src blob:; frame-ancestors https://lightstage.invalid; base-uri 'none'; form-action 'none'";
      string type=key=="index.html"?"text/html; charset=utf-8\r\nContent-Security-Policy: "+policy:"application/javascript; charset=utf-8";
      e.Response=env.CreateWebResourceResponse(new MemoryStream(bytes,false),200,"OK",headers+type);
      return true;
    }
  }
}
