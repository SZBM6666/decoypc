using System;
class Program { static void Main(string[] args) { if (args.Length == 0) throw new ArgumentException("The argument --input is required."); Console.WriteLine(args[0]); } }
