using System; using System.Collections.Generic; using System.IO; using System.Linq; using System.Numerics; using System.Reflection; using System.Text; using System.Text.RegularExpressions; using System.Xml; using System.Xml.Serialization;
public class Note { public string Title; public int Count { get; set; } public List<string> Tags = new List<string>(); }
static class P {
  static void T(string n, Func<object> f) { try { Console.WriteLine(n + ": " + f()); } catch (Exception e) { Console.WriteLine(n + ": !" + e.GetType().Name + " " + e.Message); } }
  static string Kind(object o) { return o.GetType().Name + "/" + Convert.GetTypeCode(o); }
  static string Props(Type t) { return string.Join(",", t.GetProperties().Select(p => p.PropertyType.Name + " " + p.Name).OrderBy(x => x, StringComparer.Ordinal).ToArray()); }
  static void Main() {
    T("boxed", () => string.Join(" ", new object[] { true, 'c', (short)1, (ushort)1, (byte)1, (sbyte)1, 1, 1u, 1L, 1ul, 1f, 1d, 1m, "s", DayOfWeek.Friday, new DateTime(1) }.Select(Kind).ToArray()));
    T("version", () => Props(typeof(Version)) + " " + typeof(Version).GetProperty("Minor").GetValue(new Version(3, 7), null));
    T("tuple", () => Props(typeof(Tuple<int, string>)));
    T("pair", () => Props(typeof(KeyValuePair<string, bool>)) + " " + (typeof(KeyValuePair<string, bool>).GetConstructor(new[] { typeof(string), typeof(bool) }) is ConstructorInfo));
    T("name", () => { var n = new AssemblyName("part, Version=1.2.0.0, Culture=neutral, PublicKeyToken=null"); var b = new AssemblyName("part"); return n.CultureInfo.Name + "|" + n.Version + "|" + (b.CultureInfo == null) + "|" + (b.Version == null) + "|" + n.Flags; });
    T("big", () => BigInteger.Pow(new BigInteger(7), 60) % 1000007 + " " + BigInteger.Parse("123456789012345678901234567890").ToByteArray().Length);
    T("xml", () => { var s = new XmlSerializer(typeof(Note)); var w = new StringWriter(); s.Serialize(w, new Note { Title = "a<b", Count = 4, Tags = { "x", "y" } }); var back = (Note)s.Deserialize(new StringReader(w.ToString())); return back.Title + back.Count + string.Join("", back.Tags.ToArray()); });
    T("spaces", () => { var m = new XmlNamespaceManager(new NameTable()); m.AddNamespace("a", "u1"); m.PushScope(); m.AddNamespace("a", "u2"); string t = m.LookupNamespace("a"); m.PopScope(); return t + m.LookupNamespace("a") + m.LookupPrefix("u1") + (m.LookupNamespace("zz") == null); });
    T("invoke", () => { var c = typeof(Uri).GetConstructor(new[] { typeof(string) }); return c.Invoke(BindingFlags.Default, null, new object[] { "https://a.example/b" }, null); });
    T("enum", () => string.Join(",", Enum.GetNames(typeof(DayOfWeek)).Take(2).ToArray()) + Enum.IsDefined(typeof(DayOfWeek), 9));
  }
}
