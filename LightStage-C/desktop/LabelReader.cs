// Optional Windows OCR. The host receives a bounded luminance thumbnail, never
// a file name or path. A missing OCR language pack must not block the studio.
using System;
using System.Threading.Tasks;
#if LABEL_OCR
using Windows.Storage.Streams;
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
#endif

namespace LightStage {
  internal sealed partial class Studio {
    int labelJobs;
    async void ReadProductLabel(string message){
      var args=message.Split(new char[]{':'},5);
      int id,w,h;
      if(args.Length!=5||!int.TryParse(args[1],out id)||id<0)return;
      string prefix="label:"+id+":";
      if(labelJobs>=2 || !int.TryParse(args[2],out w)||!int.TryParse(args[3],out h)
         ||w<24||h<24||w>1280||h>1280||args[4].Length!=4*((w*h+2)/3)){
        Post(prefix);return;
      }
      ++labelJobs;
      string text="";
      try {
        var bytes=Convert.FromBase64String(args[4]);
        if(bytes.Length==w*h)text=await Task.Run(()=>RecognizeLabel(bytes,w,h));
      } catch(Exception) {
        // Inference is optional on Windows N, older versions and unprovisioned machines.
      } finally { --labelJobs; }
      Post(prefix+text);
    }

    internal static async Task<string> RecognizeLabel(byte[] gray,int w,int h) {
#if LABEL_OCR
      var engine=OcrEngine.TryCreateFromUserProfileLanguages();
      if(engine==null){
        foreach(var language in OcrEngine.AvailableRecognizerLanguages) {
          engine=OcrEngine.TryCreateFromLanguage(language);
          if(engine!=null)break;
        }
      }
      if(engine==null)return "";
      IBuffer pixels;
      using(var writer=new DataWriter()){
        writer.WriteBytes(gray);
        pixels=writer.DetachBuffer();
      }
      using(var bitmap=SoftwareBitmap.CreateCopyFromBuffer(pixels,BitmapPixelFormat.Gray8,w,h)){
        var job=engine.RecognizeAsync(bitmap);
        var ready=new TaskCompletionSource<bool>();
        job.Completed=(operation,status)=>ready.TrySetResult(true);
        await ready.Task.ConfigureAwait(false);
        var result=job.GetResults();
        string text=result.Text??"";
        return text.Substring(0,Math.Min(1000,text.Length));
      }
#else
      return await Task.FromResult("");
#endif
    }
  }
}
