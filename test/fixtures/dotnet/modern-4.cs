using System; using System.Collections.Generic; using System.Threading; using System.Threading.Tasks; using System.Runtime.CompilerServices;
static class P {
 static async IAsyncEnumerable<int> Count(int n, [EnumeratorCancellation] CancellationToken t = default) { for (int i = 0; i < n; i++) { await Task.Delay(1, t); yield return i; } }
 static async Task Main() { int s = 0; await foreach (var x in Count(3)) s += x; Console.WriteLine(s); await foreach (var x in Count(3).ConfigureAwait(false)) s += x; Console.WriteLine(s); await using (var q = new Q()) Console.WriteLine("in"); }
 class Q : IAsyncDisposable { public ValueTask DisposeAsync() { Console.WriteLine("gone"); return default; } }
}
