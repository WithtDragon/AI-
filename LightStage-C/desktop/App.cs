// Windows desktop host. The UI is an embedded resource, never a network page.
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("LightStage 3D")]
[assembly: AssemblyProduct("LightStage 3D")]
[assembly: AssemblyDescription("LightStage 虚拟摄影棚")]
[assembly: AssemblyVersion("0.15.0.0")]
[assembly: AssemblyFileVersion("0.15.0.0")]

namespace LightStage {
  internal static class Program {
    [STAThread]
    static int Main(string[] args) {
#if QA
      Console.OutputEncoding=new System.Text.UTF8Encoding(false);
#endif
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      try {
        using (var main = new Studio(args.Length == 1 ? args[0] : null)) {
          Application.Run(main);
          return main.Result;
        }
      } catch(Exception e) {
#if QA
        Console.Error.WriteLine(e);
#else
        MessageBox.Show("LightStage 启动失败。请确认完整解压了程序目录。\n" + e.Message, "LightStage", MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
        return 2;
      }
    }
  }

  internal sealed partial class Studio : Form {
    // Reserved .invalid origin. Every request is fulfilled or denied locally.
    const string Origin = "https://lightstage.invalid/";
    readonly WebView2 view = new WebView2();
    readonly string firstFile;
    readonly string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LightStage", "Desktop", "Profile");
    readonly byte[] ui;
    CoreWebView2 core;
    bool started, closing;
    int transfers;
    public int Result {get; private set;}
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int val, int size);
    public Studio(string file) {
      firstFile = file;
      Text = "LightStage 3D  ·  虚拟摄影棚";
      StartPosition = FormStartPosition.CenterScreen;
      BackColor = Color.FromArgb(19,19,21);
      Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
      Rectangle area=Screen.PrimaryScreen.WorkingArea;
      MinimumSize = new Size(Math.Min(950,area.Width),Math.Min(620,area.Height));
      double dpi;
      using(var screen=Graphics.FromHwnd(IntPtr.Zero))dpi=screen.DpiX/96.0;
      Size = new Size((int)Math.Min(1520*dpi,area.Width*.91),(int)Math.Min(960*dpi,area.Height*.92));
      if(area.Width/dpi <= 1480 || area.Height/dpi <= 840)WindowState=FormWindowState.Maximized;
      using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("LightStage.UI"))
      using(var buffer=new MemoryStream()){input.CopyTo(buffer);ui=buffer.ToArray();}
      view.DefaultBackgroundColor=BackColor;
      view.Dock=DockStyle.Fill;
      Controls.Add(view);
#if QA
      profile=Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "TestProfile");
      ShowInTaskbar=false;Opacity=0;Size=new Size(1344,800);WindowState=FormWindowState.Normal;
#endif
      Shown+=Start;
      FormClosing+=ExitStudio;
    }

    // Preserve the user's desktop scaling where possible. On high-DPI screens
    // a physically small window still needs room for both inspectors.
    void FitWorkspace(object sender,EventArgs args) {
      var size=view.ClientSize;
      if(closing||view.IsDisposed||size.Width<200||size.Height<150)return;
      double dpi;
      using(var g=view.CreateGraphics())dpi=g.DpiX/96.0;
      double fit=Math.Min(size.Width/1100.0,size.Height/650.0);
      double zoom=Math.Min(1,Math.Max(1,fit)/dpi);
      if(Math.Abs(view.ZoomFactor-zoom)>.005)view.ZoomFactor=zoom;
    }

    async void Start(object sender,EventArgs args) {
      try {
        int dark=1;
        DwmSetWindowAttribute(Handle,20,ref dark,sizeof(int));
        var env=await CoreWebView2Environment.CreateAsync(null,profile);
        await view.EnsureCoreWebView2Async(env);
        if(IsDisposed)return;
        core=view.CoreWebView2;
        var s=core.Settings;
        s.AreDefaultContextMenusEnabled=false;
        s.IsStatusBarEnabled=false;
        s.AreBrowserAcceleratorKeysEnabled=false;
        s.AreDevToolsEnabled=false;
        s.IsZoomControlEnabled=false;
        view.SizeChanged+=FitWorkspace;
        FitWorkspace(null,EventArgs.Empty);
        s.IsPinchZoomEnabled=false;
        s.IsSwipeNavigationEnabled=false;
        s.IsPasswordAutosaveEnabled=false;
        s.IsGeneralAutofillEnabled=false;
        s.AreHostObjectsAllowed=false;
        view.AllowExternalDrop=false;
        core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
        core.WebResourceRequested+=(o,e)=>{
          if(ServeSample(env,e)||ServeFlow(env,e))return;
          if(e.Request.Uri==Origin && e.ResourceContext==CoreWebView2WebResourceContext.Document) {
            e.Response=env.CreateWebResourceResponse(new MemoryStream(ui,false),200,"OK",
              "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; worker-src blob:; connect-src 'self'; frame-src 'self' about: https://sample.lightstage.invalid; base-uri 'none'; form-action 'none'");
          } else if(!e.Request.Uri.StartsWith("blob:"+Origin,StringComparison.Ordinal) &&
                    !e.Request.Uri.StartsWith("data:",StringComparison.Ordinal)) {
            e.Response=env.CreateWebResourceResponse(null,403,"Forbidden","Cache-Control: no-store");
          }
        };
        core.NavigationStarting+=(o,e)=>{e.Cancel=e.Uri!=Origin;};
        core.NewWindowRequested+=(o,e)=>e.Handled=true;
        core.PermissionRequested+=(o,e)=>e.State=CoreWebView2PermissionState.Deny;
        core.WebMessageReceived+=OnMessage;
        core.DownloadStarting+=(o,e)=>{e.Cancel=true;e.Handled=true;};
        core.NavigationCompleted+=(o,e)=>{
          if(!e.IsSuccess&&!started)Fail("界面加载失败 · "+e.WebErrorStatus);
        };
        core.ProcessFailed+=(o,e)=>{
          if(!closing&&(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited ||
            e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited))
            Fail("预览进程已停止，请重新打开 LightStage。");
        };
        core.Navigate(Origin);
      } catch(WebView2RuntimeNotFoundException){
        Fail("请安装 Microsoft Edge WebView2 运行时，再启动 LightStage。");
      } catch(Exception ex){Fail(ex.ToString());}
    }
    void Post(string text){
      if(!closing && core!=null && !view.IsDisposed)core.PostWebMessageAsString(text);
    }
    void Fail(string message){
      if(closing||IsDisposed)return;
      Result=1;closing=true;
      BeginInvoke((Action)(()=>{
#if QA
        Console.Error.WriteLine(message);
#else
        MessageBox.Show(this,message,"LightStage",MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
        Close();
      }));
    }
    void OnMessage(object o,CoreWebView2WebMessageReceivedEventArgs e){
      if(e.Source!=Origin||closing)return;
      string message;
      try{message=e.TryGetWebMessageAsString();}catch{return;}
      if(message=="ready"&&!started){
        started=true;
        view.Focus();
#if QA
        BeginInvoke((Action)RunTest);
#else
        if(!String.IsNullOrEmpty(firstFile))OpenFile(firstFile);
#endif
      }else if(message.StartsWith("label:",StringComparison.Ordinal)&&message.Length<2200000){
        ReadProductLabel(message);
      }else if(message.StartsWith(flowPrefix,StringComparison.Ordinal)){
        HandleWorkflow(message.Substring(flowPrefix.Length));
      }else if(message=="sample"||message=="sample-pick"){
        BeginInvoke((Action)(()=>ChooseSample(message=="sample-pick")));
      }else if(message=="sample-release"){
        UnmountSample();
      }else if(message=="open"){
        BeginInvoke((Action)(()=>{
          using(var d=new OpenFileDialog{Title="打开 LightStage 场景",Filter="LightStage 场景 (*.scene.json;*.json)|*.scene.json;*.json",CheckFileExists=true,Multiselect=false,RestoreDirectory=true}){
            if(d.ShowDialog(this)==DialogResult.OK)OpenFile(d.FileName);
          }
        }));
      }else if(message.StartsWith("save:")){
        BeginInvoke((Action)(()=>BeginWrite(message.Substring(5))));
      }else if(message.StartsWith("part:")){
        WritePart(message.Substring(5));
      }else if(message=="abort"){
        FinishWrite("无法读取导出数据，请重试");
      }else if(message.StartsWith("title:")&&message.Length<=75){
        Text=message.Substring(6).Replace("\r"," ").Replace("\n"," ")+"   —   LightStage 3D";
      }
    }
    async void ChooseSample(bool pick){
      try {
        const string zip="AI--lightstage-b-modeling-3dgs.zip";
        string app=AppDomain.CurrentDomain.BaseDirectory,location=null;
        if(!pick){
          string[] candidates={
#if QA
            Environment.GetEnvironmentVariable("LIGHTSTAGE_TEST_SAMPLE"),
#endif
            Path.Combine(app,"LightStage-B","demo","index.html"),
            Path.GetFullPath(Path.Combine(app,@"..\LightStage-B\demo\index.html")),
            Path.GetFullPath(Path.Combine(app,@"..\..\..\LightStage-B\demo\index.html")),
            Path.Combine(app,zip),Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"Downloads",zip)
          };
          location=Array.Find(candidates,f=>File.Exists(f));
        }
        if(location==null){
          using(var d=new OpenFileDialog{Title="选择原始 B 分支 ZIP 或 LightStage-B 下的 demo/index.html",Filter="B 样品包 (*.zip;index.html)|*.zip;index.html",RestoreDirectory=true}){
            if(d.ShowDialog(this)!=DialogResult.OK){Post("sample-error:尚未选择样品包。");return;}
            location=d.FileName;
          }
        }
        if(await MountSample(location))Post("sample-ready");
      } catch(Exception ex){Post("sample-error:"+ex.Message);}
    }
    void OpenFile(string file){
      try {
        var f=new FileInfo(file);
        if(!f.Extension.Equals(".json",StringComparison.OrdinalIgnoreCase)||!f.Exists||f.Length>100000){
          Post("notice:请选择不超过 100 KB 的 LightStage 场景 JSON");return;
        }
        Post("scene:"+File.ReadAllText(f.FullName));
      } catch(Exception){Post("notice:无法读取场景文件，请检查文件位置和读取权限");}
    }

    // The UI suggests a basename only. All destination paths come from the
    // system dialog. Commit the completed file in one step, in the same folder.
    FileStream output;
    string path,temp;
    long total;
    bool overwrite;
    void FinishWrite(string notice) {
      try {if(output!=null)output.Dispose();}catch(IOException){}
      output=null;
      if(temp!=null){try{File.Delete(temp);}catch(Exception){}}
      temp=null;path=null;transfers=0;Post("done:"+notice);
    }
    void BeginWrite(string data){
      if(transfers!=0)return;
      transfers=1;
      try {
        int sep=data.IndexOf(':');
        if(sep<1||!long.TryParse(data.Substring(0,sep),out total)||total<1||total>536870912)
          throw new InvalidDataException();
        string name=data.Substring(sep+1);
        string ext=Path.GetExtension(name).ToLowerInvariant();
        if(name.Length>130||name!=Path.GetFileName(name)||name.IndexOfAny(Path.GetInvalidFileNameChars())>=0||
          (ext!=".json"&&ext!=".png"&&ext!=".zip"&&ext!=".glb"))throw new InvalidDataException();
#if QA
        path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"check"+ext);
#else
        string label=ext==".png"?"PNG 图片":ext==".glb"?"三维模型":ext==".zip"?"ZIP 文件":"LightStage 场景";
        using(var save=new SaveFileDialog{
          Title="保存"+label, FileName=name,Filter=label+" (*"+ext+")|*"+ext,
          DefaultExt=ext.Substring(1),AddExtension=true,OverwritePrompt=true,RestoreDirectory=true
        }){
          if(save.ShowDialog(this)!=DialogResult.OK){FinishWrite("已取消保存");return;}
          path=save.FileName;
        }
#endif
        if(!String.Equals(Path.GetExtension(path),ext,StringComparison.OrdinalIgnoreCase)){
          FinishWrite("文件扩展名应为 "+ext);return;
        }
        overwrite=File.Exists(path);
        string tmp=Path.Combine(Path.GetDirectoryName(path),".lightstage-"+Guid.NewGuid().ToString("N")+".tmp");
        output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536);
        temp=tmp;Post("next");
      }catch(Exception ex){FinishWrite("无法保存文件 · "+ex.Message);}
    }
    void WritePart(string part){
      if(output==null)return;
      try {
        if(part.Length<1||part.Length>524288)throw new InvalidDataException();
        byte[] block=Convert.FromBase64String(part);
        if(block.Length==0||block.Length+output.Position>total)throw new InvalidDataException();
        output.Write(block,0,block.Length);
        if(output.Position<total){Post("next");return;}
        output.Flush(true);output.Dispose();output=null;
        if(overwrite&&File.Exists(path))File.Replace(temp,path,null);
        else File.Move(temp,path);
        temp=null;FinishWrite("已保存 "+Path.GetFileName(path));
      }catch(Exception ex){FinishWrite("写入失败 · "+ex.Message);}
    }
    async void ExitStudio(object o,FormClosingEventArgs e){
      if(closing||!started||core==null||e.CloseReason==CloseReason.WindowsShutDown)return;
      e.Cancel=true;
      if(working){
        if(reply!=null)HandleWorkflow("confirm:cancel");
        Post("notice:正在处理建模任务，请在完成后关闭");return;
      }
      if(transfers>0){Post("notice:文件正在写入，请稍后关闭");return;}
      try{
        var save=core.ExecuteScriptAsync("window.LSDesktop.flush()");
        if(await Task.WhenAny(save,Task.Delay(1200))==save && await save=="false"){
          if(MessageBox.Show(this,"当前场景未能自动保存。仍然退出吗？","LightStage",MessageBoxButtons.YesNo,MessageBoxIcon.Warning)!=DialogResult.Yes)return;
        }
      }catch{}
      if(!IsDisposed){closing=true;BeginInvoke((Action)Close);}
    }
  }
}
