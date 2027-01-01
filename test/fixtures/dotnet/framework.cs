using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Xml;
using System.Diagnostics;
using System.IO.Compression;
using System.ComponentModel;
using System.Collections.Specialized;
static class P {
 static void Part(string n, Action a) { try { Console.Write(n + ": "); a(); } catch (Exception e) { Console.Write("[" + e.GetType().Name + " " + e.Message.Replace("\r\n", " ") + "]"); } Console.WriteLine(); }
 static async Task<int> Bad() { await Task.Delay(2); throw new InvalidOperationException("bad"); }
 static async Task Both() { try { await Bad(); } catch (InvalidOperationException e) { Console.Write("caught " + e.Message); } finally { Console.Write(" fin"); } }
 enum E1 : byte { A = 1, B = 2 } [Flags] enum F1 { X = 1, Y = 2, Z = 4 }
 struct S1 { public int A; public short B; public byte C; }
 class Node : IComparable<Node> { public int V; public int CompareTo(Node o) { return V.CompareTo(o.V); } public override string ToString() { return "N" + V; } }
 static IEnumerable<int> Gen() { try { yield return 1; yield return 2; } finally { Console.Write("end "); } }
 static void Main() { Thread.CurrentThread.CurrentCulture = CultureInfo.InvariantCulture; Thread.CurrentThread.CurrentUICulture = CultureInfo.InvariantCulture;
 Part("async", () => Both().Wait()); Part("async2", () => Console.Write(Bad().Result));
 Part("num", () => Console.Write(1e16 + " " + 1.1f + " " + 1e-5 + " " + 0.0001 + " " + 123456789012345678.0 + " " + (0.1 + 0.2) + " " + 1.0 / 3 + " " + (1.0 / 3).ToString("R") + " " + 1e15 + " " + 1e7f + " " + double.Epsilon));
 Part("fmt", () => Console.Write(string.Format("{0,8:F2}|{1,-6}|{2:X8}|{3:0.##}|{4:#,#}|{5:00000}|{6:0.0%}|{7:e3}|{8:G3}|{9:(0);-0}", 3.14159, "ab", 255, 2.50, 1234567, 42, 0.123, 12345.678, 1234.5, 5)));
 Part("fmt2", () => Console.Write(new DateTime(2024, 2, 3, 4, 5, 6, 789).ToString("yy-M-d H:m:s.fff tt ddd MMM") + " " + " " + new TimeSpan(1, 2, 3, 4, 5) + " " + new TimeSpan(1, 2, 3, 4, 5).ToString(@"d\.hh\:mm") + " " + TimeSpan.FromSeconds(90.5).TotalMinutes));
 Part("date", () => { DateTime d; Console.Write(DateTime.TryParseExact("03/02/2024 14:05", "dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out d) + " " + d.ToString("s") + " " + DateTime.TryParseExact("3/2/2024", "dd/MM/yyyy", null, DateTimeStyles.None, out d) + " " + DateTime.ParseExact("2024-02-03T04:05:06Z", "yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal).ToString("o") + " " + new DateTime(2024, 1, 31).AddMonths(1).ToString("yyyyMMdd") + " " + (new DateTime(2024, 3, 1) - new DateTime(2024, 2, 1)).Days + " " + DateTime.DaysInMonth(2023, 2) + " " + DateTime.IsLeapYear(2024)); });
 Part("enum", () => Console.Write((F1)3 + " " + (F1)8 + " " + E1.B + " " + (E1)9 + " " + Enum.Format(typeof(E1), E1.B, "x") + " " + Enum.GetUnderlyingType(typeof(E1)) + " " + ((F1)7).ToString("F") + " " + Enum.IsDefined(typeof(E1), (byte)2) + " " + Enum.Parse(typeof(F1), "x, y", true) + " " + ((F1)3).HasFlag(F1.Y) + " " + Enum.GetValues(typeof(F1)).Length));
 Part("arg", () => { throw new ArgumentException("m", "p"); }); Part("arg2", () => { throw new ArgumentOutOfRangeException("p", 3, "m"); }); Part("arg3", () => { throw new ArgumentNullException("p", "m"); }); Part("agg", () => { throw new AggregateException("m", new Exception("a"), new Exception("b")); }); Part("io", () => { File.OpenRead(@"C:\nope.bin"); }); Part("dir", () => { Directory.GetFiles(@"C:\nope"); });
 Part("nullref", () => { string s = null; Console.Write(s.Length); }); Part("div", () => { int z = 0; Console.Write(1 / z); }); Part("over", () => { int z = int.MaxValue; Console.Write(checked(z + 1)); }); Part("bounds", () => { var a = new int[2]; Console.Write(a[2]); }); Part("unbox", () => { object o = 1; Console.Write((long)o); });
 Part("conv", () => Console.Write(Convert.ToInt32("12") + " " + Convert.ToString(10, 2) + " " + Convert.ToInt32("ff", 16) + " " + Convert.ToBoolean("true") + " " + Convert.ToDouble("1.5", CultureInfo.InvariantCulture) + " " + Convert.ToChar(65) + " " + Convert.ChangeType("7", typeof(int)) + " " + Convert.ToByte('a')));
 Part("iter", () => { foreach (var x in Gen()) { Console.Write(x + " "); break; } }); Part("sort", () => { var l = new List<Node> { new Node { V = 3 }, new Node { V = 1 } }; l.Sort(); Console.Write(string.Join(",", l) + " " + l.Max() + " " + string.Join(",", new[] { "b", "A", "a", "B" }.OrderBy(x => x)) + " " + string.Join(",", new[] { "b", "A", "a", "B" }.OrderBy(x => x, StringComparer.Ordinal))); });
 Part("ht", () => { var h = new Hashtable { { "a", 1 } }; h["b"] = null; Console.Write(h.Count + " " + h.ContainsKey("b") + " " + h["zz"] + "."); var s = new SortedDictionary<int, string> { { 2, "b" }, { 1, "a" } }; Console.Write(string.Join(",", s)); var q = new NameValueCollection { { "k", "1" }, { "k", "2" } }; Console.Write(q["k"] + q.Count); var ll = new LinkedList<int>(); ll.AddLast(1); ll.AddFirst(0); Console.Write(ll.First.Next.Value); });
 Part("marshal", () => { var s = new S1 { A = 1, B = 2, C = 3 }; var p = Marshal.AllocHGlobal(Marshal.SizeOf(s)); Marshal.StructureToPtr(s, p, false); var b = new byte[8]; Marshal.Copy(p, b, 0, 8); Console.Write(Marshal.SizeOf(typeof(S1)) + " " + BitConverter.ToString(b, 0, 7) + " " + ((S1)Marshal.PtrToStructure(p, typeof(S1))).B + " " + Marshal.OffsetOf(typeof(S1), "C")); });
 Part("rsa", () => { using (var r = new RSACryptoServiceProvider(1024)) { var c = r.Encrypt(Encoding.ASCII.GetBytes("hello"), true); var x = r.ToXmlString(true);
using (var q = new RSACryptoServiceProvider()) { q.FromXmlString(x); Console.Write(Encoding.ASCII.GetString(q.Decrypt(c, true)) + c.Length + " " + q.KeySize + " "); var sg = q.SignData(new byte[] { 1, 2 }, "SHA256"); Console.Write(r.VerifyData(new byte[] { 1, 2 }, "SHA256", sg) + " " + r.VerifyData(new byte[] { 1, 3 }, "SHA256", sg) + " " + q.ExportCspBlob(false).Length + " " + q.ExportCspBlob(true).Length + " "); var z = new RSACryptoServiceProvider(); z.ImportCspBlob(q.ExportCspBlob(true)); Console.Write(z.ToXmlString(false) == r.ToXmlString(false)); try { z.FromXmlString(r.ToXmlString(false)); z.Decrypt(c, true); } catch (CryptographicException) { Console.Write(" nokey"); } } } });
 Part("crypto", () => { using (var a = new RijndaelManaged { KeySize = 256, BlockSize = 256, Mode = CipherMode.CBC, Key = new byte[32], IV = new byte[32] }) Console.Write(Convert.ToBase64String(a.CreateEncryptor().TransformFinalBlock(new byte[5], 0, 5)));
using (var d = new TripleDESCryptoServiceProvider { Key = Encoding.ASCII.GetBytes("0123456789abcdef"), Mode = CipherMode.ECB }) Console.Write(BitConverter.ToString(d.CreateEncryptor().TransformFinalBlock(new byte[8], 0, 8)));
using (var k = new Rfc2898DeriveBytes("pw", Encoding.ASCII.GetBytes("saltsalt"), 10)) Console.Write(BitConverter.ToString(k.GetBytes(4)) + BitConverter.ToString(k.GetBytes(4)));
using (var pd = new PasswordDeriveBytes("pw", Encoding.ASCII.GetBytes("salt"))) Console.Write(BitConverter.ToString(pd.GetBytes(6))); });
 Part("xml", () => { var d = new XmlDocument(); d.LoadXml("<a x='1'><b>t</b><b>u</b></a>"); Console.Write(d.SelectNodes("//b").Count + d.SelectSingleNode("/a/b[2]").InnerText + d.DocumentElement.GetAttribute("x") + d.OuterXml); });
 Part("regex", () => Console.Write(Regex.Replace("John Smith", @"(\w+) (\w+)", "$2 $1") + string.Join("|", Regex.Split("a1b2c", @"\d")) + Regex.Match("k=v;", @"(?<k>\w)=(?<v>\w)").Groups["v"].Value + Regex.Escape("a.b")));
 Part("refl", () => { var t = typeof(Node); Console.Write(string.Join(",", t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Select(m => m.Name)) + " " + t.GetField("V").FieldType + " " + typeof(IComparable).IsAssignableFrom(typeof(string)) + " " + typeof(P).GetMethod("Gen", BindingFlags.NonPublic | BindingFlags.Static).ReturnType + " " + Activator.CreateInstance(typeof(List<>).MakeGenericType(typeof(int))).GetType() + " " + (Delegate.CreateDelegate(typeof(Func<int, int>), typeof(Math).GetMethod("Abs", new[] { typeof(int) })) as Func<int, int>)(-4)); });
 Part("ref2", () => { typeof(P).GetMethod("Thrower", BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, null); });
 Part("text", () => Console.Write(BitConverter.ToString(Encoding.Unicode.GetBytes("aé")) + " " + BitConverter.ToString(Encoding.UTF8.GetPreamble()) + " " + Encoding.GetEncoding(1252).GetString(new byte[] { 0x80, 0xe9 }).Length + " " + Encoding.ASCII.GetString(new byte[] { 65, 200 }) + " " + new string('x', 3) + " " + "a,b,,c".Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries).Length + " " + "Stra\u00dfe".ToUpperInvariant().Length + " " + string.Compare("a", "B", true) + " " + string.CompareOrdinal("a", "B") + " " + "abc".IndexOf("C", StringComparison.OrdinalIgnoreCase) + " " + "x".CompareTo("y") + " " + "tEsT wOrd".Normalize().ToLower() + " " + CultureInfo.InvariantCulture.TextInfo.ToTitleCase("the end") + " " + "abc".LastIndexOfAny(new[] { 'a', 'b' }) + " " + "a\tb".Trim('a')));
 Part("wait", () => { var e = new ManualResetEvent(false); int n = 0; for (int i = 0; i < 3; i++) ThreadPool.QueueUserWorkItem(o => { if (Interlocked.Increment(ref n) == 3) e.Set(); }); Console.Write(e.WaitOne(1000) + " " + n + " " + Monitor.TryEnter(e) + " "); var m = new Mutex(true, "mm"); Console.Write(m.WaitOne(0)); var bw = new BackgroundWorker { WorkerReportsProgress = true }; var done = new ManualResetEvent(false); bw.DoWork += (s, a) => { a.Result = (int)a.Argument + 1; bw.ReportProgress(5); }; bw.ProgressChanged += (s, a) => Console.Write(" p" + a.ProgressPercentage); bw.RunWorkerCompleted += (s, a) => { Console.Write(" r" + a.Result); done.Set(); }; bw.RunWorkerAsync(4); done.WaitOne(2000); });
 Part("gzip", () => { var m = new MemoryStream();
using (var g = new DeflateStream(m, CompressionMode.Compress, true)) g.Write(new byte[1000], 0, 1000); m.Position = 0; var o = new MemoryStream(); new DeflateStream(m, CompressionMode.Decompress).CopyTo(o); Console.Write(o.Length); });
 Part("url", () => { var u = new Uri("http://user:pw@host.example:8080/a/b.php?x=1#f"); Console.Write(u.Scheme + u.Host + u.Port + u.AbsolutePath + u.Query + u.Fragment + u.UserInfo + u.Segments.Length + u.PathAndQuery + u.Authority + " " + new Uri(new Uri("http://h.example/a/b"), "../c") + " " + Uri.EscapeDataString("ä &") + " " + Uri.IsWellFormedUriString("http://x", UriKind.Absolute) + " " + Path.GetFileName(u.LocalPath)); });
 Part("bits", () => Console.Write(BitConverter.ToInt32(new byte[] { 1, 2, 3, 4 }, 0) + " " + BitConverter.ToString(BitConverter.GetBytes(1.5)) + " " + new Guid("00112233-4455-6677-8899-aabbccddeeff").ToByteArray()[0] + " " + new BitArray(new byte[] { 5 }).Cast<bool>().Count(b => b) + " " + Buffer.ByteLength(new int[3]) + " " + IPAddress.HostToNetworkOrder(1) + " " + new IPAddress(new byte[] { 1, 2, 3, 4 }) + " " + (5 >> 1) + (-5 >> 1) + unchecked((uint)(-1)) + " " + (char)('a' + 1)));
 Part("linq", () => { var r = from a in new[] { 1, 2, 3 } join b in new[] { 2, 3, 4 } on a equals b into g from x in g.DefaultIfEmpty() orderby a descending select a + ":" + x; Console.Write(string.Join(",", r) + " " + new[] { 1, 2, 3 }.ToLookup(x => x % 2)[1].Count() + " " + new[] { 3, 1 }.SequenceEqual(new List<int> { 3, 1 }) + " " + Enumerable.Range(1, 5).Where((x, i) => i % 2 == 0).Average() + " " + new[] { "a", "bb" }.ToDictionary(x => x.Length)[2]); });
 }
 static void Thrower() { throw new ApplicationException("deep"); }
}
