using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text;
static class P {
  [StructLayout(LayoutKind.Sequential)] struct MEM { public uint len, load; public ulong total, avail, tp, ap, tv, av, ae; }
  [StructLayout(LayoutKind.Sequential)] class MEMC { public uint len = 64, load; public ulong total, avail, tp, ap, tv, av, ae; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct SYSINFO { public ushort arch, res; public uint page; public IntPtr min, max, mask; public uint cpus, type, gran; public ushort level, rev; }
  [StructLayout(LayoutKind.Sequential)] struct ST { public ushort y, m, dow, d, h, mi, s, ms; }
  [StructLayout(LayoutKind.Sequential)] struct FT { public uint lo, hi; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct OSV { public int size, major, minor, build, platform; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string sp; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)] struct PE32 { public uint size, usage, pid; public IntPtr heap; public uint mod, threads, parent; public int pri; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
  [StructLayout(LayoutKind.Sequential)] struct POWER { public byte ac, flag, pct, r; public int life, full; }
  [DllImport("kernel32")] static extern bool GlobalMemoryStatusEx(ref MEM m);
  [DllImport("kernel32", EntryPoint = "GlobalMemoryStatusEx")] static extern bool Mem2([In, Out] MEMC m);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool GetDiskFreeSpaceEx(string p, out ulong a, out ulong b, out ulong c);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool GetDiskFreeSpace(string p, out uint a, out uint b, out uint c, out uint d);
  [DllImport("kernel32")] static extern bool GetSystemTimes(out long a, out long b, out long c);
  [DllImport("kernel32")] static extern bool GetProcessTimes(IntPtr h, out long a, out long b, out long c, out long d);
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool GetVersionEx(ref OSV v);
  [DllImport("ntdll", CharSet = CharSet.Unicode)] static extern int RtlGetVersion(ref OSV v);
  [DllImport("kernel32")] static extern void GetSystemInfo(out SYSINFO s);
  [DllImport("kernel32")] static extern void GetNativeSystemInfo(ref SYSINFO s);
  [DllImport("kernel32")] static extern void GetSystemTime(out ST s);
  [DllImport("kernel32")] static extern void GetLocalTime(out ST s);
  [DllImport("kernel32")] static extern void GetSystemTimeAsFileTime(out FT s);
  [DllImport("kernel32")] static extern bool QueryPerformanceCounter(out long a);
  [DllImport("kernel32")] static extern bool QueryPerformanceFrequency(out long a);
  [DllImport("kernel32")] static extern uint GetTickCount(); [DllImport("kernel32")] static extern ulong GetTickCount64();
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool GetVolumeInformation(string root, StringBuilder name, int n, out uint serial, out uint comp, out uint flags, StringBuilder fs, int fn);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool GetComputerName(StringBuilder b, ref int n);
  [DllImport("advapi32", CharSet = CharSet.Auto)] static extern bool GetUserName(StringBuilder b, ref int n);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int GetTempPath(int n, StringBuilder b);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int GetWindowsDirectory(StringBuilder b, int n);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int GetSystemDirectory(StringBuilder b, int n);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int GetEnvironmentVariable(string a, StringBuilder b, int n);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int ExpandEnvironmentStrings(string a, StringBuilder b, int n);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int GetLongPathName(string a, StringBuilder b, int n);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int GetFullPathName(string a, int n, StringBuilder b, IntPtr p);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern uint GetFileAttributes(string a);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern int GetDriveType(string a);
  [DllImport("kernel32")] static extern int GetLogicalDrives();
  [DllImport("kernel32")] static extern IntPtr CreateToolhelp32Snapshot(uint f, uint p);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool Process32First(IntPtr h, ref PE32 e);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool Process32Next(IntPtr h, ref PE32 e);
  [DllImport("kernel32")] static extern bool GetSystemPowerStatus(out POWER p);
  [DllImport("kernel32")] static extern int GetCurrentProcessId(); [DllImport("kernel32")] static extern IntPtr GetCurrentProcess(); [DllImport("kernel32")] static extern int GetUserDefaultLCID(); [DllImport("kernel32")] static extern ushort GetUserDefaultUILanguage(); [DllImport("kernel32")] static extern ushort GetSystemDefaultLangID();
  [DllImport("kernel32")] static extern int GetProcessId(IntPtr h); [DllImport("kernel32")] static extern bool GetExitCodeProcess(IntPtr h, out int c); [DllImport("kernel32")] static extern bool ProcessIdToSessionId(int a, out int b);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool QueryFullProcessImageName(IntPtr h, int f, StringBuilder b, ref int n);
  [DllImport("psapi", CharSet = CharSet.Auto)] static extern int GetModuleFileNameEx(IntPtr h, IntPtr m, StringBuilder b, int n);
  [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool CreateDirectory(string a, IntPtr s); [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool CopyFile(string a, string b, bool f); [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool MoveFileEx(string a, string b, int f); [DllImport("kernel32", CharSet = CharSet.Auto)] static extern bool SetFileAttributes(string a, int f);
  [DllImport("kernel32", CharSet = CharSet.Auto, SetLastError = true)] static extern IntPtr CreateMutex(IntPtr a, bool b, string n);
  [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r); [DllImport("user32")] static extern bool GetClientRect(IntPtr h, out RECT r); [DllImport("user32")] static extern bool GetCursorPos(out PT p); [DllImport("user32")] static extern IntPtr GetDesktopWindow(); [DllImport("user32")] static extern int GetSystemMetrics(int i);
  [DllImport("user32")] static extern bool EnumDisplaySettings(string d, int m, IntPtr p); [DllImport("user32")] static extern int GetKeyboardLayoutList(int n, IntPtr[] l); [DllImport("user32")] static extern bool IsWindow(IntPtr h);
  [DllImport("kernel32", CharSet = CharSet.Ansi)] static extern int lstrlen(string s); [DllImport("kernel32")] static extern int MulDiv(int a, int b, int c); [DllImport("msvcrt")] static extern int memcmp(byte[] a, byte[] b, long n); [DllImport("shlwapi", CharSet = CharSet.Auto)] static extern bool PathFileExists(string s);
  [DllImport("advapi32")] static extern bool OpenProcessToken(IntPtr h, int a, out IntPtr t); [DllImport("advapi32")] static extern bool GetTokenInformation(IntPtr t, int c, out int v, int n, out int r); [DllImport("advapi32", EntryPoint = "GetTokenInformation")] static extern bool TokenPtr(IntPtr t, int c, IntPtr v, int n, out int r); [DllImport("advapi32")] static extern IntPtr GetSidSubAuthority(IntPtr s, int i); [DllImport("advapi32")] static extern IntPtr GetSidSubAuthorityCount(IntPtr s); [DllImport("shell32")] static extern bool IsUserAnAdmin();
  [DllImport("shell32", CharSet = CharSet.Unicode)] static extern int SHGetFolderPath(IntPtr a, int f, IntPtr t, int g, StringBuilder b); [DllImport("shell32")] static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid g, int f, IntPtr t, out IntPtr p); [DllImport("shell32", CharSet = CharSet.Unicode)] static extern IntPtr CommandLineToArgvW(string s, out int n);
  [DllImport("ntdll")] static extern int NtQueryInformationProcess(IntPtr h, int c, out IntPtr v, int n, out int r); [DllImport("wininet")] static extern bool InternetGetConnectedState(out int f, int r); [DllImport("kernel32")] static extern bool CheckRemoteDebuggerPresent(IntPtr h, ref bool b); [DllImport("kernel32")] static extern bool Beep(int a, int b);
  static void T(string n, Func<object> f) { try { Console.WriteLine(n + ": " + (f() ?? "null")); } catch (Exception e) { Console.WriteLine(n + ": !! " + e.GetType().Name + " " + e.Message.Split('\n')[0]); } }
  static StringBuilder B() { return new StringBuilder(300); }
  static void Main() {
    IntPtr me = GetCurrentProcess(); uint a, b, c, d; ulong x, y, z; long q, r, s, t; int n = 300, k;
    T("mem", () => { var m = new MEM { len = 64 }; return GlobalMemoryStatusEx(ref m) + " " + (m.total > 4000000000) + (m.avail > 100000000) + (m.load > 0 && m.load < 100) + (m.avail < m.total); });
    T("memc", () => { var m = new MEMC(); return Mem2(m) + " " + (m.total > 4000000000); });
    T("disk", () => GetDiskFreeSpaceEx("C:\\", out x, out y, out z) + " " + (y > 90000000000) + (x > 1000000) + (x < y));
    T("disk2", () => GetDiskFreeSpace("C:\\", out a, out b, out c, out d) + " " + a + " " + b + (d > 1000000));
    T("systimes", () => GetSystemTimes(out q, out r, out s) + " " + (q > 0) + (r > q)); T("proctimes", () => GetProcessTimes(me, out q, out r, out s, out t) + " " + (q > 130000000000000000));
    T("ver", () => { var v = new OSV { size = Marshal.SizeOf(typeof(OSV)) }; return GetVersionEx(ref v) + " " + (v.major >= 6) + v.platform; }); T("rtl", () => { var v = new OSV { size = Marshal.SizeOf(typeof(OSV)) }; return RtlGetVersion(ref v) + " " + v.major + (v.build > 19000); });
    T("sysinfo", () => { SYSINFO i; GetSystemInfo(out i); return i.arch + " " + i.page + (i.cpus >= 2) + i.gran; }); T("native", () => { var i = new SYSINFO(); GetNativeSystemInfo(ref i); return i.arch + " " + (i.cpus >= 2); });
    T("time", () => { ST i; GetSystemTime(out i); return i.y == DateTime.UtcNow.Year && i.m == DateTime.UtcNow.Month && i.d == DateTime.UtcNow.Day; }); T("local", () => { ST i; GetLocalTime(out i); return i.y == DateTime.Now.Year; }); T("ft", () => { FT i; GetSystemTimeAsFileTime(out i); return i.hi > 30000000; });
    T("qpc", () => QueryPerformanceCounter(out q) + " " + (q > 0) + QueryPerformanceFrequency(out r) + (r > 0)); T("tick", () => (GetTickCount() > 600000) + " " + (GetTickCount64() > 600000));
    T("vol", () => { var l = B(); var f = B(); return GetVolumeInformation("C:\\", l, 300, out a, out b, out c, f, 300) + " " + f + (a != 0) + b; }); T("computer", () => { var l = B(); n = 300; return GetComputerName(l, ref n) + " " + (l.ToString() == Environment.MachineName) + (n == l.Length); }); T("user", () => { var l = B(); n = 300; return GetUserName(l, ref n) + " " + (l.ToString() == Environment.UserName) + (n == l.Length + 1); });
    T("temp", () => { var l = B(); return GetTempPath(300, l) == l.Length && l.Length > 5; }); T("win", () => { var l = B(); GetWindowsDirectory(l, 300); return l.ToString().ToLower(); }); T("sys", () => { var l = B(); GetSystemDirectory(l, 300); return l.ToString().ToLower(); }); T("env", () => { var l = B(); return GetEnvironmentVariable("SystemRoot", l, 300) + l.ToString().ToLower(); }); T("expand", () => { var l = B(); ExpandEnvironmentStrings("%SystemRoot%\\x", l, 300); return l.ToString().ToLower(); }); T("long", () => { var l = B(); return GetLongPathName("C:\\Windows", l, 300) + l.ToString().ToLower(); }); T("full", () => { var l = B(); return GetFullPathName("C:\\Windows\\..\\a", 300, l, IntPtr.Zero) + l.ToString(); });
    T("attr", () => (GetFileAttributes("C:\\Windows") & 16) + " " + GetFileAttributes("C:\\none.x")); T("drive", () => GetDriveType("C:\\") + " " + (GetLogicalDrives() & 4));
    T("snap", () => { var h = CreateToolhelp32Snapshot(2, 0); var e = new PE32 { size = (uint)Marshal.SizeOf(typeof(PE32)) }; int count = 0; bool seen = false; if (Process32First(h, ref e)) do { count++; if (e.exe.ToLower() == "explorer.exe") seen = e.pid > 0; } while (Process32Next(h, ref e)); return (count > 10) + " " + seen; });
    T("power", () => { POWER p; return GetSystemPowerStatus(out p); }); T("pid", () => (GetCurrentProcessId() == Process.GetCurrentProcess().Id) + " " + (GetProcessId(me) == Process.GetCurrentProcess().Id)); T("lang", () => (GetUserDefaultLCID() > 0) + " " + (GetUserDefaultUILanguage() > 0) + (GetSystemDefaultLangID() > 0)); T("exit", () => GetExitCodeProcess(me, out k) + " " + k); T("session", () => ProcessIdToSessionId(GetCurrentProcessId(), out k));
    T("image", () => { var l = B(); n = 300; return QueryFullProcessImageName(me, 0, l, ref n) + " " + (l.ToString() == Process.GetCurrentProcess().MainModule.FileName) + (n == l.Length); }); T("module", () => { var l = B(); return GetModuleFileNameEx(me, IntPtr.Zero, l, 300) == l.Length && l.ToString().EndsWith(".exe"); });
    T("mutex", () => { var m1 = CreateMutex(IntPtr.Zero, false, "demo1"); int e1 = Marshal.GetLastWin32Error(); var m2 = CreateMutex(IntPtr.Zero, false, "demo1"); return (m1 != IntPtr.Zero) + " " + e1 + " " + Marshal.GetLastWin32Error(); });
    T("rect", () => { RECT w; return GetWindowRect(GetDesktopWindow(), out w) + " " + (w.r - w.l == GetSystemMetrics(0)) + GetClientRect(GetDesktopWindow(), out w) + (w.b > 500); }); T("cursor", () => { PT p; return GetCursorPos(out p); }); T("layout", () => GetKeyboardLayoutList(0, null) > 0); T("iswin", () => IsWindow(GetDesktopWindow()));
    T("lstr", () => lstrlen("abc") + MulDiv(10, 3, 2) + " " + memcmp(new byte[] { 1, 2 }, new byte[] { 1, 2 }, 2) + PathFileExists("C:\\Windows") + PathFileExists("C:\\nope"));
    T("token", () => { IntPtr h; bool o = OpenProcessToken(me, 8, out h); int v; bool g = GetTokenInformation(h, 20, out v, 4, out k); return o + " " + g + k; }); T("integrity", () => { IntPtr h; OpenProcessToken(me, 8, out h); TokenPtr(h, 25, IntPtr.Zero, 0, out k); var p = Marshal.AllocHGlobal(Math.Max(k, 64)); bool g = TokenPtr(h, 25, p, k, out k); var sid = Marshal.ReadIntPtr(p); int last = Marshal.ReadByte(GetSidSubAuthorityCount(sid)); return g + " " + (Marshal.ReadInt32(GetSidSubAuthority(sid, last - 1)) >= 0x2000); });
    T("folder", () => { var l = B(); return SHGetFolderPath(IntPtr.Zero, 26, IntPtr.Zero, 0, l) + " " + (l.ToString() == Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)); }); T("known", () => { IntPtr p; int e = SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out p); return e + " " + Marshal.PtrToStringUni(p).EndsWith("Downloads"); }); T("argv", () => { var p = CommandLineToArgvW("a \"b c\"", out k); return k + Marshal.PtrToStringUni(Marshal.ReadIntPtr(p, IntPtr.Size)); });
    T("dbgport", () => { IntPtr v; return NtQueryInformationProcess(me, 7, out v, IntPtr.Size, out k) + " " + v; }); T("remote", () => { bool v = true; return CheckRemoteDebuggerPresent(me, ref v) + " " + v; }); T("net", () => InternetGetConnectedState(out k, 0));
  }
}
