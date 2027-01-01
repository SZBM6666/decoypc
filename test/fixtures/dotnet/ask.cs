using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
static class Ask
{
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int Work();
    [DllImport("kernel32.dll")] static extern IntPtr VirtualAlloc(IntPtr at, UIntPtr size, uint type, uint protect);
    static void Main()
    {
#if ASK
        if (MessageBox.Show("SampleDriver is not installed. Do you want to install it now?", "Sample", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
#endif
        var file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "SampleDriver_setup.exe");
        var program = new byte[2048]; program[0] = 0x4d; program[1] = 0x5a; program[0x3c] = 0x80; program[0x80] = 0x50; program[0x81] = 0x45; program[0x84] = 0x4c; program[0x85] = 1;
        File.WriteAllBytes(file, program);
        Process.Start(new ProcessStartInfo(file, "-install") { UseShellExecute = false });
        var code = new byte[] { 0x53, 0x0f, 0xa2, 0x5b, 0xc3 };
        var at = VirtualAlloc(IntPtr.Zero, (UIntPtr)code.Length, 0x3000, 0x40);
        Marshal.Copy(code, 0, at, code.Length);
        ((Work)Marshal.GetDelegateForFunctionPointer(at, typeof(Work)))();
        Console.WriteLine("done");
    }
}
