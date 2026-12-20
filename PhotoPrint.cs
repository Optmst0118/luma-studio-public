using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Printing;
using System.Windows.Forms;
using System.IO;
class PhotoPrint {
 static RectangleF Fit(Image image, RectangleF area) {
  float width=100*image.Width/image.HorizontalResolution, height=100*image.Height/image.VerticalResolution;
  float s=Math.Min(1,Math.Min(area.Width/width,area.Height/height));
  return new RectangleF(area.X+(area.Width-width*s)/2,area.Y+(area.Height-height*s)/2,width*s,height*s);
 }
 [STAThread] static int Main(string[] args){
  Application.EnableVisualStyles();
  try {
   using(var img=Image.FromFile(args[0],true))
   using(var doc=new PrintDocument())
   using(var dlg=new PrintDialog()){
    if(args.Length==2 && args[1]=="--check"){
     var box=Fit(img,new RectangleF(0,0,1000,1200));
     return Math.Abs(box.Width-400)<.1 && Math.Abs(box.Height-600)<.1 ? 0 : 2;
    }
    doc.DocumentName=Path.GetFileName(args[0]);
    dlg.Document=doc;dlg.UseEXDialog=true;dlg.AllowSomePages=false;dlg.AllowSelection=false;
    if(dlg.ShowDialog()!=DialogResult.OK)return 0;
    var ps=doc.DefaultPageSettings;
    ps.Landscape=img.Width>img.Height;
    var box2=Fit(img,ps.PrintableArea);
    string info=doc.PrinterSettings.PrinterName+"  /  "+ps.PaperSize.PaperName+
     String.Format("\n预计图像区域  {0:F1} × {1:F1} mm\n份数  {2}\n",box2.Width*.254,box2.Height*.254,doc.PrinterSettings.Copies);
    if(box2.Width+.1<100*img.Width/img.HorizontalResolution)info+="纸张或不可打印边距限制了尺寸，将缩小到可打印区域。\n";
    if(MessageBox.Show(info+"\n确认发送到打印机？","摄影工坊 · 核对尺寸",MessageBoxButtons.OKCancel,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.OK)return 0;
    doc.PrintPage+=(s,e)=>{
     var area=e.PageSettings.PrintableArea;
     var frame=Fit(img,area);
     frame.Offset(-area.X,-area.Y);
     e.Graphics.InterpolationMode=InterpolationMode.HighQualityBicubic;
     e.Graphics.DrawImage(img,frame);e.HasMorePages=false;
    };
    doc.Print();
   }
   return 0;
  }catch(Exception e){MessageBox.Show(e.Message,"打印失败");return 1;}
 }
}
