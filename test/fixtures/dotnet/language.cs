using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
abstract class Shape { public abstract double Area(); public virtual string Name() { return "shape"; } }
class Square : Shape { double side; public Square(double s) { side = s; } public override double Area() { return side * side; } public override string Name() { return base.Name() + ":square"; } }
struct Pair { public int X, Y; public Pair(int x, int y) { X = x; Y = y; } public override string ToString() { return X + "/" + Y; } }
class Best<T> where T : IComparable<T> { List<T> all = new List<T>(); public void Add(T v) { all.Add(v); } public T Max() { T m = all[0]; foreach (T v in all) if (v.CompareTo(m) > 0) m = v; return m; } }
static class Late { public static readonly string Text = Make(); static string Make() { return "late"; } }
enum Color { Red, Green = 5, Blue }
class Program {
  static int counter = 3;
  static readonly byte[] table = { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 };
  static IEnumerable<int> Squares(int n) { for (int i = 0; i < n; i++) yield return i * i; }
  static async Task<int> Double(int a) { await Task.Delay(500); return a * 2; }
  static void Main(string[] args) {
    Shape s = new Square(3); Console.WriteLine(s.Name() + " " + s.Area());
    Console.WriteLine(string.Join(",", Squares(6).Where(x => x % 2 == 0).Select(x => x.ToString()).ToArray()));
    var b = new Best<string>(); b.Add("x"); b.Add("zz"); b.Add("a"); Console.WriteLine(b.Max());
    try { int zero = 0; Console.WriteLine(5 / zero); } catch (DivideByZeroException e) { Console.WriteLine(e.Message); } finally { counter++; }
    var p = new Pair(3, 4); var q = p; q.X = 7; object boxed = p; Console.WriteLine(p + " " + q + " " + boxed);
    Console.WriteLine(Color.Green + " " + (int)Color.Blue + " " + Late.Text);
    Console.WriteLine(Double(21).Result);
    var t = new Thread(() => { Thread.Sleep(100); Console.WriteLine("thread " + counter); }); t.Start(); t.Join();
    Console.WriteLine(long.MaxValue + " " + ulong.MaxValue + " " + unchecked((int)0xdeadbeef));
    var grid = new int[2, 3]; grid[1, 2] = 5; Console.WriteLine(grid[1, 2] + grid.Length);
    Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes("h\u00e9llo")) + " " + BitConverter.ToString(table));
    var r = new Random(12345); var made = new byte[16]; r.NextBytes(made); Console.WriteLine(new Guid(made).ToString("N") + " " + r.Next(5, 100));
    var ticks = 0; var timer = new System.Timers.Timer(5); timer.Elapsed += (o, e) => ticks++; timer.Start(); Thread.Sleep(5000); timer.Stop(); Console.WriteLine("awake " + (ticks > 10));
  }
}
