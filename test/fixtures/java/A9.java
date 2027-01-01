import java.io.*; import java.util.*;
public class A9 {
  static class XorIn extends FilterInputStream { int k; XorIn(InputStream i, int k) { super(i); this.k = k; } public int read() throws IOException { int c = in.read(); return c < 0 ? c : c ^ k; } public int read(byte[] b, int o, int n) throws IOException { int c = in.read(b, o, n); for (int i = 0; i < c; i++) b[o + i] ^= k; return c; } }
  static class XorOne extends InputStream { InputStream i; XorOne(InputStream i) { this.i = i; } public int read() throws IOException { int c = i.read(); return c < 0 ? c : c ^ 7; } }
  static class XorOut extends FilterOutputStream { XorOut(OutputStream o) { super(o); } public void write(int b) throws IOException { out.write(b ^ 7); } }
  static class Count extends FilterOutputStream { int n; Count(OutputStream o) { super(o); } public void write(byte[] b, int o, int l) throws IOException { out.write(b, o, l); n += l; } }
  static class Log extends OutputStream { StringBuilder s = new StringBuilder(); public void write(int b) { s.append((char) b); } }
  static class Wrap extends BufferedInputStream { Wrap(InputStream i) { super(i); } public int read() throws IOException { int c = super.read(); return c == 'b' ? 'B' : c; } }
  static class Data extends DataOutputStream { Data(OutputStream o) { super(o); } void two() throws IOException { writeInt(2); writeUTF("é"); } }
  static byte[] x(String s) { byte[] b = s.getBytes(); for (int i = 0; i < b.length; i++) b[i] ^= 7; return b; }
  public static void main(String[] a) throws Exception {
    System.out.println(new String(new XorIn(new ByteArrayInputStream(x("secret text")), 7).readAllBytes()));
    System.out.println(new BufferedReader(new InputStreamReader(new XorIn(new ByteArrayInputStream(x("line1\nline2")), 7))).readLine());
    System.out.println(new Scanner(new XorOne(new ByteArrayInputStream(x("one two")))).next());
    DataInputStream d = new DataInputStream(new XorOne(new ByteArrayInputStream(new byte[]{7, 7, 7, 14, 6}))); System.out.println(d.readInt() + " " + d.readByte() + " " + d.read());
    XorIn i = new XorIn(new ByteArrayInputStream(x("abcdef")), 7); byte[] b = new byte[3]; System.out.println(i.read() + " " + i.read(b) + new String(b) + " " + i.available() + " " + i.skip(1) + " " + (char) i.read() + " " + i.read() + i.read(b));
    ByteArrayOutputStream o = new ByteArrayOutputStream(); XorOut xo = new XorOut(o); xo.write("hello".getBytes()); xo.write('!'); xo.flush(); xo.close(); System.out.println(new String(x(o.toString())));
    Count c = new Count(new ByteArrayOutputStream()); c.write(new byte[5]); c.write(new byte[9], 1, 3); System.out.println(c.n);
    Log l = new Log(); PrintStream p = new PrintStream(l); p.print("pr" + 1); p.println(true); p.write("zz".getBytes()); p.flush(); System.out.println(l.s.toString().trim().replace("\r", ""));
    Log m = new Log(); try (Writer w = new OutputStreamWriter(m)) { w.write("chars"); } new ObjectOutputStream(m).flush(); System.out.println(m.s.length()); Log g = new Log(); try (java.util.zip.GZIPOutputStream z = new java.util.zip.GZIPOutputStream(g)) { z.write(new byte[50]); } System.out.println((int) g.s.charAt(0) + " " + (g.s.length() > 10));
    System.out.println(new String(new Wrap(new ByteArrayInputStream("abc".getBytes())).readAllBytes()) + (char) new Wrap(new ByteArrayInputStream("bc".getBytes())).read());
    ByteArrayOutputStream q = new ByteArrayOutputStream(); Data dd = new Data(q); dd.two(); System.out.println(q.size() + " " + dd.size() + " " + Arrays.toString(q.toByteArray()));
    PrintStream old = System.out; ByteArrayOutputStream cap = new ByteArrayOutputStream(); System.setOut(new PrintStream(cap) { public void println(String s) { super.println("[" + s + "]"); } }); System.out.println("captured"); System.setOut(old); System.out.println(cap.toString().trim());
    new XorOne(new ByteArrayInputStream(x("copy"))).transferTo(old); old.println(); ObjectInputStream oi = null; ByteArrayOutputStream so = new ByteArrayOutputStream(); ObjectOutputStream oo = new ObjectOutputStream(so); oo.writeObject(List.of("a", 1)); oo.close(); oi = new ObjectInputStream(new XorOne(new XorOne(new ByteArrayInputStream(so.toByteArray())))); System.out.println(oi.readObject());
  }
}
