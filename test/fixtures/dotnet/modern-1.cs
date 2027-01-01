using System;
using System.Buffers;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Numerics;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

record Person(string Name, int Age) { public string? Note { get; init; } }
class Reply { [JsonPropertyName("access_token")] public string? Token { get; set; } [JsonIgnore] public int Hidden { get; set; } = 4; public List<int> Items { get; set; } = new(); public Dictionary<string, double>? Map { get; set; } public DateTime? When { get; set; } }
static class Program
{
    static void Part(string name, Action work) { try { Console.Write(name + ": "); work(); } catch (Exception e) { Console.Write(e.GetType().Name + " " + e.Message.Split('\n')[0].Trim()); } Console.WriteLine(); }
    static async IAsyncEnumerable<int> Count(int n, [EnumeratorCancellation] CancellationToken token = default) { for (int i = 0; i < n; i++) { await Task.Delay(1, token); yield return i; } }
    static string Hex(ReadOnlySpan<byte> b) => Convert.ToHexString(b);
    static async Task Main()
    {
        byte[] key = Enumerable.Range(0, 32).Select(i => (byte)i).ToArray(), iv = new byte[12], text = Encoding.UTF8.GetBytes("hello world");
        Part("gcm", () => { using var g = new AesGcm(key, 16); byte[] c = new byte[11], t = new byte[16], p = new byte[11]; g.Encrypt(iv, text, c, t); g.Decrypt(iv, c, t, p); Console.Write(Hex(c) + Hex(t) + Encoding.UTF8.GetString(p)); t[0]++; g.Decrypt(iv, c, t, p); });
        Part("kdf", () => Console.Write(Hex(Rfc2898DeriveBytes.Pbkdf2("pw", key, 100, HashAlgorithmName.SHA256, 20)) + Hex(HKDF.DeriveKey(HashAlgorithmName.SHA256, key, 20, text, iv))));
        Part("ecb", () => { using var a = Aes.Create(); a.Key = key; var c = a.EncryptEcb(text, PaddingMode.PKCS7); Console.Write(Hex(c) + Encoding.UTF8.GetString(a.DecryptEcb(c, PaddingMode.PKCS7)) + Hex(a.EncryptCbc(text, new byte[16]))); });
        Part("hash", () => Console.Write(Hex(SHA256.HashData(text))[..16] + Hex(HMACSHA256.HashData(key, text))[..16] + Hex(MD5.HashData(text)) + CryptographicOperations.FixedTimeEquals(key, text)));
        Part("zlib", () => { var m = new MemoryStream(); using (var z = new ZLibStream(m, CompressionLevel.Optimal, true)) z.Write(text); m.Position = 0; Console.Write(new StreamReader(new ZLibStream(m, CompressionMode.Decompress)).ReadToEnd()); });
        Part("linq", () => { var a = new[] { 3, 1, 4, 1, 5, 9, 2, 6 }; Console.Write(string.Join(",", a.Index().Select(x => x.Index * x.Item)) + " " + string.Join(",", a.CountBy(x => x % 3)) + " " + string.Join(",", a.TakeLast(3)) + " " + string.Join(",", a.SkipLast(3)) + " " + string.Join(",", a.OrderDescending()) + " " + string.Join(",", a.ExceptBy(new[] { 0 }, x => x % 2)) + " " + string.Join(",", a.IntersectBy(new[] { 0, 1 }, x => x % 4)) + " " + string.Join(",", a.UnionBy(new[] { 12 }, x => x % 5)) + " " + string.Join("|", a.Chunk(3).Select(c => c.Length)) + " " + a.MaxBy(x => x % 6) + a.TryGetNonEnumeratedCount(out var n) + n); });
        Part("json", () => { var r = JsonSerializer.Deserialize<Reply>("{\"access_token\":\"abc\",\"Items\":[1,2],\"Map\":{\"a\":1.5},\"Hidden\":9,\"When\":\"2024-05-06T07:08:09\"}")!; Console.Write(r.Token + r.Items.Count + r.Map!["a"] + r.Hidden + r.When!.Value.Day + " " + JsonSerializer.Serialize(r)); });
        Part("json2", () => { Console.Write(JsonSerializer.Serialize(new Person("Al", 5) { Note = "x\"<é" }) + JsonSerializer.Serialize(new { a = 1, b = new[] { true, false }, c = (string?)null }, new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true })); });
        Part("json3", () => { var p = JsonSerializer.Deserialize<Person>("{\"name\":\"Bo\",\"AGE\":7}", new JsonSerializerOptions { PropertyNameCaseInsensitive = true }); Console.Write(p); var o = JsonSerializer.Deserialize<Person>("{\"name\":\"Bo\"}"); Console.Write(o); });
        Part("node", () => { var n = JsonNode.Parse("{\"a\":[1,{\"b\":\"c\"}],\"d\":2.5}")!; n["e"] = 5; ((JsonArray)n["a"]!).Add("z"); Console.Write(n["a"]![1]!["b"]!.GetValue<string>() + (double)n["d"]! + n.ToJsonString()); });
        Part("doc", () => { using var d = JsonDocument.Parse("{\"a\":[1,2,{\"x\":null}],\"s\":\"t\\u0041\"}"); foreach (var p in d.RootElement.EnumerateObject()) Console.Write(p.Name + p.Value.ValueKind + p.Value + ";"); Console.Write(d.RootElement.TryGetProperty("q", out _)); d.RootElement.GetProperty("q"); });
        Part("record", () => { var a = new Person("A", 1); var b = a with { Age = 2 }; Console.Write(a + " " + b + (a == b) + (a == new Person("A", 1)) + a.Equals(b)); var (n, g) = b; Console.Write(n + g); });
        Part("span", () => { Span<int> s = stackalloc int[4]; s.Fill(7); s[1] = 2; var t = s.Slice(1, 2); Console.Write(t.Length + t[0] + string.Join(",", t.ToArray())); ReadOnlySpan<char> c = "one,two,three"; int i = c.IndexOf(','); Console.Write(c[..i].ToString() + c[(i + 1)..].LastIndexOf(',') + int.Parse("42".AsSpan())); foreach (var r in c.Split(',')) Console.Write("[" + c[r].ToString() + "]"); s.Sort(); s.Reverse(); Console.Write(s[0]); });
        Part("binary", () => { Span<byte> b = stackalloc byte[8]; BinaryPrimitives.WriteInt32BigEndian(b, 0x01020304); BinaryPrimitives.WriteUInt16LittleEndian(b[4..], 0xABCD); Console.Write(Hex(b) + BinaryPrimitives.ReadUInt32LittleEndian(b) + BinaryPrimitives.ReverseEndianness((short)0x0102)); Console.Write(MemoryMarshal.Read<int>(b) + "," + MemoryMarshal.Cast<byte, ushort>(b)[2] + "," + BitConverter.ToInt32(b)); });
        Part("bits", () => Console.Write(BitOperations.LeadingZeroCount(16u) + " " + BitOperations.TrailingZeroCount(48) + " " + BitOperations.PopCount(255UL) + " " + BitOperations.RotateLeft(0x80000001u, 4) + " " + BitOperations.Log2(1000) + " " + BitOperations.RoundUpToPowerOf2(100u) + " " + BitOperations.RotateRight(1UL, 1)));
        Part("pool", () => { var a = ArrayPool<byte>.Shared.Rent(10); Console.Write(a.Length); ArrayPool<byte>.Shared.Return(a); var w = new ArrayBufferWriter<byte>(); w.Write(text); Console.Write(w.WrittenCount + Encoding.ASCII.GetString(w.WrittenSpan[..5])); });
        Part("hexs", () => Console.Write(Hex(Convert.FromHexString("0aFF")) + Convert.ToHexStringLower(new byte[] { 0xAB }) + string.Join("/", "a\r\nb\nc".ReplaceLineEndings("|")) + "abc".Contains('B', StringComparison.OrdinalIgnoreCase)));
        Part("time", () => Console.Write(new DateOnly(2024, 2, 28).AddDays(2).ToString("yyyy-MM-dd") + new TimeOnly(5, 6).ToString("HH:mm") + DateTime.UnixEpoch.Year + DateTimeOffset.FromUnixTimeSeconds(86400).ToString("o") + TimeSpan.FromMinutes(90)));
        Part("ranges", () => { var a = new[] { 1, 2, 3, 4, 5 }; Console.Write(string.Join(",", a[1..^1]) + a[^1] + "hello"[1..3]); });
        Part("tuple", () => { var t = (a: 1, b: "x"); var u = (1, "x"); Console.Write((t == u) + t.ToString() + HashCode.Combine(1, 2).Equals(HashCode.Combine(1, 2))); });
        Part("generic math", () => Console.Write(Sum(new[] { 1, 2, 3 }) + Sum(new[] { 1.5, 2.5 }) + int.Clamp(9, 1, 5) + " " + Math.BitDecrement(1.0).ToString("R") + UInt128.MaxValue + " " + Int128.Parse("-5")));
        Part("interp", () => { int v = 42; double d = 3.14159; Console.Write($"{v,6}|{v,-6}|{d:F2}|{v:X4}|{DateTime.UnixEpoch:yyyy}|{(object?)null}|{'c'}"); Console.Write($"""raw "{v}" text"""); });
        Part("switch", () => { object[] all = { 1, "two", 3.0, null!, new[] { 1, 2 }, new Person("Z", 70) }; foreach (var o in all) Console.Write(o switch { int i and > 0 => "int" + i, string { Length: 3 } s => s, null => "null", int[] and [1, .. var rest] => "list" + rest.Length, Person { Age: >= 65 } p => p.Name, _ => "?" } + " "); });
        Part("immutable", () => { var l = ImmutableList<int>.Empty.Add(1).AddRange(new[] { 2, 3 }); var d = ImmutableDictionary<string, int>.Empty.SetItem("a", 1); var b = ImmutableArray.Create(1, 2); Console.Write(l.Count + l.Remove(2).Count + d["a"] + b.Length); });
        Part("collections", () => { List<int> l = [1, 2, .. new[] { 3, 4 }]; var q = new PriorityQueue<string, int>(); q.Enqueue("b", 2); q.Enqueue("a", 1); Console.Write(string.Join(",", l) + q.Dequeue() + q.Count); foreach (ref var x in CollectionsMarshal.AsSpan(l)) x *= 2; Console.Write(l.Sum()); var dict = new Dictionary<string, int>(); CollectionsMarshal.GetValueRefOrAddDefault(dict, "k", out bool had)++; Console.Write(dict["k"] + "" + had); });
        Part("ip", () => Console.Write(IPEndPoint.Parse("1.2.3.4:80") + " " + IPAddress.Parse("::1").IsIPv4MappedToIPv6 + IPAddress.Loopback.MapToIPv6()));
        int sum = 0; await foreach (var x in Count(4)) sum += x; await foreach (var x in Count(3).WithCancellation(CancellationToken.None).ConfigureAwait(false)) sum += x; Console.WriteLine("async " + sum);
        var ch = Channel.CreateUnbounded<int>(); _ = Task.Run(async () => { for (int i = 0; i < 3; i++) { await ch.Writer.WriteAsync(i); await Task.Yield(); } ch.Writer.Complete(); }); await foreach (var x in ch.Reader.ReadAllAsync()) sum += x; Console.WriteLine("channel " + sum);
        var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(5)); int ticks = 0; while (ticks < 3 && await timer.WaitForNextTickAsync()) ticks++; Console.WriteLine("ticks " + ticks);
        int total = 0; await Parallel.ForEachAsync(new[] { 1, 2, 3 }, async (x, t) => { await Task.Delay(1, t); Interlocked.Add(ref total, x); }); Console.WriteLine("parallel " + total);
        try { await Task.Delay(1000).WaitAsync(TimeSpan.FromMilliseconds(5)); } catch (TimeoutException) { Console.WriteLine("late"); }
        var gate = new Lock(); lock (gate) Console.WriteLine("lock"); using var sem = new SemaphoreSlim(1); await sem.WaitAsync(); Console.WriteLine(sem.CurrentCount);
        await using (var f = new MemoryStream()) { await JsonSerializer.SerializeAsync(f, new[] { 1, 2 }); Console.WriteLine(Encoding.UTF8.GetString(f.ToArray())); }
    }
    static T Sum<T>(T[] all) where T : INumber<T> { T s = T.Zero; foreach (var x in all) s += x; return s; }
}
