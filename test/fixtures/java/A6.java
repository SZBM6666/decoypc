import java.io.*; import java.nio.charset.*;
public class A6 {
  public static void main(String[] args) throws Exception {
    byte[] data = new byte[5000]; java.util.Arrays.fill(data, (byte) 'x'); char[] c = new char[1025];
    PushbackInputStream p = new PushbackInputStream(new ByteArrayInputStream(data), 3); byte[] three = new byte[3]; int n = p.read(three, 0, 3); p.unread(three, 0, n);
    Reader r = new InputStreamReader(p, StandardCharsets.UTF_8.newDecoder().onUnmappableCharacter(CodingErrorAction.REPORT)); StringBuilder b = new StringBuilder(); int k; while ((k = r.read(c, 0, 1024)) > 0) b.append(k).append(' '); System.out.println(b + "end" + k);
    r = new StringReader("a".repeat(3000)); b = new StringBuilder(); while ((k = r.read(c, 0, 1024)) > 0) b.append(k).append(' '); System.out.println(b + "end" + k);
    r = new BufferedReader(new InputStreamReader(new ByteArrayInputStream(data))); b = new StringBuilder(); while ((k = r.read(c, 0, 1024)) > 0) b.append(k).append(' '); System.out.println(b + "end" + k);
    r = new InputStreamReader(new SequenceInputStream(new ByteArrayInputStream(data), new ByteArrayInputStream(data))); b = new StringBuilder(); while ((k = r.read(c)) > 0) b.append(k).append(' '); System.out.println(b + "end" + k);
  }
}
