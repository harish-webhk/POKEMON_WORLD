param([string]$Only)

Add-Type -AssemblyName System.Drawing

$source = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

public static class MascotBackgroundRemover {
  static void Add(Bitmap input, Color corner, bool[,] seen, Queue<Point> queue, int x, int y) {
    if (x < 0 || y < 0 || x >= input.Width || y >= input.Height || seen[x, y]) return;
    seen[x, y] = true;
    Color p = input.GetPixel(x, y);
    int max = Math.Max(p.R, Math.Max(p.G, p.B));
    int min = Math.Min(p.R, Math.Min(p.G, p.B));
    int chroma = max - min;
    int distance = Math.Abs(p.R - corner.R) + Math.Abs(p.G - corner.G) + Math.Abs(p.B - corner.B);
    if (p.A > 0 && chroma <= 34 && distance <= 135) queue.Enqueue(new Point(x, y));
  }
  public static void Process(string path) {
    string tempPath = path + ".processed.png";
    using (Bitmap input = new Bitmap(path)) {
      int width = input.Width, height = input.Height;
      using (Bitmap output = new Bitmap(width, height, PixelFormat.Format32bppArgb)) {
        Color corner = input.GetPixel(0, 0);
        bool[,] background = new bool[width, height];
        Queue<Point> queue = new Queue<Point>();
        bool[,] seen = new bool[width, height];
        for (int x = 0; x < width; x++) { Add(input, corner, seen, queue, x, 0); Add(input, corner, seen, queue, x, height - 1); }
        for (int y = 0; y < height; y++) { Add(input, corner, seen, queue, 0, y); Add(input, corner, seen, queue, width - 1, y); }
        int[] dx = { 1, -1, 0, 0, 1, 1, -1, -1 }, dy = { 0, 0, 1, -1, 1, -1, 1, -1 };
        while (queue.Count > 0) {
          Point point = queue.Dequeue();
          background[point.X, point.Y] = true;
          for (int i = 0; i < 8; i++) Add(input, corner, seen, queue, point.X + dx[i], point.Y + dy[i]);
        }
        Rectangle bounds = new Rectangle(width, height, 0, 0);
        for (int y = 0; y < height; y++) for (int x = 0; x < width; x++) {
          Color p = input.GetPixel(x, y);
          if (background[x, y]) output.SetPixel(x, y, Color.FromArgb(0, p.R, p.G, p.B));
          else { output.SetPixel(x, y, Color.FromArgb(p.A, p.R, p.G, p.B)); bounds = Rectangle.Union(bounds, new Rectangle(x, y, 1, 1)); }
        }
        int pad = 2;
        bounds = Rectangle.Intersect(new Rectangle(0, 0, width, height), new Rectangle(bounds.X - pad, bounds.Y - pad, bounds.Width + pad * 2, bounds.Height + pad * 2));
        using (Bitmap trimmed = output.Clone(bounds, PixelFormat.Format32bppArgb)) trimmed.Save(tempPath, ImageFormat.Png);
      }
    }
    File.Copy(tempPath, path, true);
    File.Delete(tempPath);
  }
}
"@
Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.Drawing'

$directory = Join-Path $PSScriptRoot '..\public\assets\mascots'
$files = Get-ChildItem -LiteralPath $directory -Filter '*.png'
if ($Only) { $files = $files | Where-Object { $_.Name -eq $Only } }
$files | ForEach-Object {
  [MascotBackgroundRemover]::Process($_.FullName)
  Write-Host "Processed $($_.Name)"
}
