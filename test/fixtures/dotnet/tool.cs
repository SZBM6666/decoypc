using System;
using System.Collections.Generic;
using System.Linq;
namespace Tool { public class Text { public string Turn(string s) { return new string(s.Reverse().ToArray()); } public static int Count(IEnumerable<int> all) { return all.Count(); } } }
