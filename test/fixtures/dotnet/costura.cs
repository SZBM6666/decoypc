using System; using System.Collections.Generic; using System.IO; using System.IO.Compression; using System.Reflection; using System.Threading;
static class AssemblyLoader {
  static readonly object nullCacheLock = new object(); static readonly Dictionary<string, bool> nullCache = new Dictionary<string, bool>(); static readonly Dictionary<string, string> assemblyNames = new Dictionary<string, string>(); static int isAttached;
  static AssemblyLoader() { assemblyNames.Add("part", "costura.part.dll.compressed"); }
  static string CultureToString(System.Globalization.CultureInfo culture) { return culture == null ? "" : culture.Name; }
  static Assembly ReadExistingAssembly(AssemblyName name) { foreach (Assembly assembly in AppDomain.CurrentDomain.GetAssemblies()) { AssemblyName own = assembly.GetName(); if (string.Equals(own.Name, name.Name, StringComparison.InvariantCultureIgnoreCase) && string.Equals(CultureToString(own.CultureInfo), CultureToString(name.CultureInfo), StringComparison.InvariantCultureIgnoreCase)) return assembly; } return null; }
  static void CopyTo(Stream source, Stream destination) { byte[] buffer = new byte[81920]; int count; while ((count = source.Read(buffer, 0, buffer.Length)) != 0) destination.Write(buffer, 0, count); }
  static Stream LoadStream(string fullName) { Assembly own = Assembly.GetExecutingAssembly(); if (fullName.EndsWith(".compressed")) { using (Stream stream = own.GetManifestResourceStream(fullName)) using (DeflateStream source = new DeflateStream(stream, CompressionMode.Decompress)) { MemoryStream memory = new MemoryStream(); CopyTo(source, memory); memory.Position = 0L; return memory; } } return own.GetManifestResourceStream(fullName); }
  static Stream LoadStream(Dictionary<string, string> names, string name) { string value; return names.TryGetValue(name, out value) ? LoadStream(value) : null; }
  static byte[] ReadStream(Stream stream) { byte[] data = new byte[stream.Length]; stream.Read(data, 0, data.Length); return data; }
  static Assembly ReadFromEmbeddedResources(AssemblyName name) { string text = name.Name.ToLowerInvariant(); if (name.CultureInfo != null && !string.IsNullOrEmpty(name.CultureInfo.Name)) text = name.CultureInfo.Name + "." + text; byte[] raw; using (Stream stream = LoadStream(assemblyNames, text)) { if (stream == null) return null; raw = ReadStream(stream); } return Assembly.Load(raw); }
  public static Assembly ResolveAssembly(object sender, ResolveEventArgs e) {
    lock (nullCacheLock) { if (nullCache.ContainsKey(e.Name)) return null; }
    AssemblyName name = new AssemblyName(e.Name); Assembly assembly = ReadExistingAssembly(name); if (assembly != null) return assembly;
    assembly = ReadFromEmbeddedResources(name);
    if (assembly == null) { lock (nullCacheLock) nullCache[e.Name] = true; if ((name.Flags & AssemblyNameFlags.Retargetable) != 0) assembly = Assembly.Load(name); }
    return assembly;
  }
  public static void Attach() { if (Interlocked.Exchange(ref isAttached, 1) == 1) return; AppDomain.CurrentDomain.AssemblyResolve += ResolveAssembly; }
}
static class Program { static void Main() { AssemblyLoader.Attach(); Run(); } static void Run() { Console.WriteLine(Sums.Adder.Add(20, 22) + Sums.Adder.Say("packed")); Console.WriteLine(typeof(Sums.Adder).Assembly.GetName().Name + "|" + typeof(Sums.Adder).Assembly.Location + "|"); } }
