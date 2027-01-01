namespace Demo.PluginHost {
  public interface IPluginNet { void ReadPacket(string pipe, object[] items); }
  public interface IHostNet { void SendToServer(byte[] data); }
}
