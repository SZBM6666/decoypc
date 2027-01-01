using System; using System.Threading; using System.Threading.Tasks;
static class P {
 static async Task<int> Bad() { await Task.Delay(5); throw new InvalidOperationException("bad"); }
 static void Main() {
  var t = Bad(); try { t.Wait(); } catch (AggregateException e) { Console.WriteLine(e.InnerException.Message + t.Status + t.IsFaulted + t.Exception.InnerExceptions.Count); }
  try { Console.WriteLine(Bad().Result); } catch (AggregateException e) { Console.WriteLine("R " + e.Message); }
  try { Bad().GetAwaiter().GetResult(); } catch (InvalidOperationException e) { Console.WriteLine("G " + e.Message); }
  var h = new Thread(() => { try { Bad().Wait(); } catch (AggregateException) { Console.WriteLine("thread"); } }); h.Start(); h.Join();
  Task.Run(async () => { try { await Bad(); } catch (Exception e) { Console.WriteLine("lambda " + e.Message); } finally { Thread.Sleep(3); Console.WriteLine("fin"); } Thread.Sleep(5); for (int i = 0; i < 3000000; i++) x += i; Console.WriteLine("long " + x); }).Wait();
  try { Task.WaitAll(Bad(), Task.Delay(1)); } catch (AggregateException e) { Console.WriteLine("all " + e.InnerExceptions.Count); }
  Bad().ContinueWith(q => Console.WriteLine("cont " + q.IsFaulted + q.Exception.GetBaseException().Message)).Wait();
  Bad().ContinueWith(q => Console.WriteLine("never"), TaskContinuationOptions.OnlyOnRanToCompletion).ContinueWith(z => Console.WriteLine("z " + z.IsCanceled)).Wait();
 } static long x;
}
