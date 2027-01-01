using System;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
class Program {
  static void Main() {
    var text = Encoding.UTF8.GetBytes("The quick brown fox jumps over the lazy dog");
    Console.WriteLine(BitConverter.ToString(MD5.Create().ComputeHash(text)).Replace("-", ""));
    Console.WriteLine(Convert.ToBase64String(new HMACSHA256(text).ComputeHash(text)));
    var keys = new Rfc2898DeriveBytes("pass", Encoding.ASCII.GetBytes("saltsalt"), 1000);
    using (var aes = new RijndaelManaged { Key = keys.GetBytes(32), IV = keys.GetBytes(16) }) {
      var shut = aes.CreateEncryptor().TransformFinalBlock(text, 0, text.Length); Console.WriteLine(Convert.ToBase64String(shut));
      using (var ms = new MemoryStream()) { using (var cs = new CryptoStream(ms, aes.CreateDecryptor(), CryptoStreamMode.Write)) cs.Write(shut, 0, shut.Length); Console.WriteLine(Encoding.UTF8.GetString(ms.ToArray())); }
    }
    using (var des = new TripleDESCryptoServiceProvider { Key = Encoding.ASCII.GetBytes("0123456789abcdefghijklmn"), Mode = CipherMode.ECB }) Console.WriteLine(Convert.ToBase64String(des.CreateEncryptor().TransformFinalBlock(text, 0, 10)));
    using (var ms = new MemoryStream()) { using (var gz = new GZipStream(ms, CompressionMode.Compress)) gz.Write(text, 0, text.Length); using (var back = new StreamReader(new GZipStream(new MemoryStream(ms.ToArray()), CompressionMode.Decompress))) Console.WriteLine(back.ReadToEnd().Length); }
  }
}
