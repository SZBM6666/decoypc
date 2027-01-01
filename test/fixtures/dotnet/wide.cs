using System.Collections.Generic;
class Program { static void Main() { var all = new List<byte[]>(); for (;;) all.Add(new byte[1 << 20]); } }
