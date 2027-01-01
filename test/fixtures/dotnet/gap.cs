using System;
using System.Runtime.InteropServices;
class Program {
  [DllImport("user32.dll")] static extern int NobodyKnowsThis(int a);
  static void Main(string[] args) { Console.WriteLine("before"); Console.WriteLine(NobodyKnowsThis(1)); Console.WriteLine("after"); }
}
