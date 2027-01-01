using System; using System.Collections.Generic; using System.Text.Json; using System.Threading; using System.Threading.Tasks; using System.Runtime.CompilerServices; using System.Linq; using System.IO;
static class P {
 static async IAsyncEnumerable<int> Count(int n) { for (int i = 0; i < n; i++) { await Task.Delay(1); yield return i; } }
 static async Task Main() {
  Console.WriteLine(JsonValueKind.String); var d = JsonDocument.Parse("[1]"); Console.WriteLine(d.RootElement.ValueKind); Console.WriteLine("x" + d.RootElement.ValueKind + DayOfWeek.Friday);
  ReadOnlySpan<char> c = "one,two,three"; int i = c.IndexOf(','); Console.WriteLine(c[(i + 1)..].ToString()); Console.WriteLine(c[(i + 1)..].LastIndexOf(',')); Console.WriteLine(int.Parse("42".AsSpan())); foreach (var r in c.Split(',')) Console.Write("[" + c[r].ToString() + "]"); Console.WriteLine();
  Span<int> s = stackalloc int[4]; s[1] = 3; s.Sort(); Console.WriteLine(s[3]); s.Reverse(); Console.WriteLine(s[0]);
  Console.WriteLine(Sum(new[] { 1, 2, 3 })); Console.WriteLine(string.Concat("a", "b", "c", "d", "e") + string.Join("-", "a", "b", "c") + string.Format("{0}{1}{2}{3}", 1, 2, 3, 4) + Path.Combine("a", "b", "c", "d", "e"));
  try { await foreach (var x in Count(3)) Console.WriteLine(x); } catch (Exception e) { Console.WriteLine(e); }
 }
 static T Sum<T>(T[] all) where T : System.Numerics.INumber<T> { T s = T.Zero; foreach (var x in all) s += x; return s; }
}
