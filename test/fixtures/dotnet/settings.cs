using System; using System.Collections.Generic; using System.Collections.ObjectModel; using System.Configuration; using System.Linq;
class Item { public string[] Names; }
class Shelf : KeyedCollection<string, Item> {
  protected override string GetKeyForItem(Item item) { return item.Names[0]; }
  protected override void InsertItem(int index, Item item) { base.InsertItem(index, item); for (int i = 1; i < item.Names.Length; ++i) Dictionary.Add(item.Names[i], item); }
  protected override void RemoveItem(int index) { Item p = Items[index]; base.RemoveItem(index); for (int i = 1; i < p.Names.Length; ++i) Dictionary.Remove(p.Names[i]); }
  public int Known { get { return Dictionary == null ? -1 : Dictionary.Count; } }
}
sealed class Prefs : ApplicationSettingsBase {
  static Prefs one = (Prefs)Synchronized(new Prefs()); public static Prefs Default { get { return one; } }
  [UserScopedSetting, DefaultSettingValue("dark")] public string Theme { get { return (string)this["Theme"]; } set { this["Theme"] = value; } }
  [UserScopedSetting, DefaultSettingValue("7")] public int Size { get { return (int)this["Size"]; } set { this["Size"] = value; } }
  [ApplicationScopedSetting, DefaultSettingValue("True")] public bool Fixed { get { return (bool)this["Fixed"]; } }
}
static class P {
  static void T(string n, Func<object> f) { try { Console.WriteLine(n + ": " + f()); } catch (Exception e) { Console.WriteLine(n + ": !" + e.GetType().Name); } }
  static void Main() {
    T("shelf", () => { var s = new Shelf(); var a = new Item { Names = new[] { "a", "b", "c" } }; string t = s.Known + ""; s.Add(a); s.Add(new Item { Names = new[] { "d" } }); t += s.Known + "" + s.Contains("b") + (s["c"] == a) + s.Count + s.Contains("zz"); s.Remove("a"); return t + s.Known + s.Contains("b") + s.Count; });
    T("again", () => { var s = new Shelf(); s.Add(new Item { Names = new[] { "a", "b" } }); s.Add(new Item { Names = new[] { "b" } }); return s.Count; });
    T("props", () => string.Join(",", Prefs.Default.Properties.Cast<SettingsProperty>().Select(p => p.Name + "=" + p.DefaultValue + ":" + p.PropertyType.Name).OrderBy(x => x, StringComparer.Ordinal).ToArray()));
    T("one", () => { var p = Prefs.Default.Properties["Theme"]; return p.Name + p.Attributes.Count + p.IsReadOnly + (Prefs.Default.Properties["none"] == null) + Prefs.Default.Properties.Count; });
    T("use", () => { Prefs.Default.Theme = "light"; Prefs.Default.Size = 9; return Prefs.Default.Theme + Prefs.Default.Size + Prefs.Default.Fixed; });
    T("reset", () => { Prefs.Default.Reset(); return Prefs.Default.Theme + Prefs.Default.Size; });
    T("missing", () => Prefs.Default["nothing"]);
    T("joined", () => { int n = Prefs.Default.Size; return n - 8 + ""; });
    T("values", () => Prefs.Default.PropertyValues.Count >= 0);
    var b = new UriBuilder("https://a.example:8443/x/y?q=1#f"); Console.WriteLine(b.Scheme + "|" + b.Host + "|" + b.Port + "|" + b.Path + "|" + b.Query + "|" + b.Fragment); b.Path = "z w"; b.Query = "k=v"; b.Port = -1; Console.WriteLine(b.Uri.AbsoluteUri + "|" + b); var c = new UriBuilder { Scheme = "http", Host = "b.example", Path = "/p" }; Console.WriteLine(c.Uri.AbsoluteUri + "|" + c.Port + "|" + c); var d = new UriBuilder("http", "c.example", 81, "q"); Console.WriteLine(d.ToString() + "|" + d.Path); Console.WriteLine(new UriBuilder("d.example/a").Uri);
  }
}
