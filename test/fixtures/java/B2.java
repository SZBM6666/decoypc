import java.util.*; import java.util.function.*; import java.util.stream.*; import java.util.zip.*; import java.lang.reflect.*; import java.lang.annotation.*;
public class B2 {
  @Retention(RetentionPolicy.RUNTIME) @interface Tag { String value() default "d"; }
  static class Count implements Spliterator<Integer> { int at, end; Count(int a, int b) { at = a; end = b; } public boolean tryAdvance(Consumer<? super Integer> c) { if (at >= end) return false; c.accept(at++); return true; } public Spliterator<Integer> trySplit() { return null; } public long estimateSize() { return end - at; } public int characteristics() { return SIZED | ORDERED; } }
  static class Sum implements Checksum { long v; public void update(int b) { v += b & 255; } public void update(byte[] b, int o, int n) { for (int i = 0; i < n; i++) update(b[o + i]); } public long getValue() { return v; } public void reset() { v = 0; } }
  static class Ints implements PrimitiveIterator.OfInt { int i; public boolean hasNext() { return i < 3; } public int nextInt() { return i++; } }
  static class Marked implements AnnotatedElement { public <T extends Annotation> T getAnnotation(Class<T> c) { for (Annotation a : getDeclaredAnnotations()) if (c.isInstance(a)) return c.cast(a); return null; } public Annotation[] getAnnotations() { return getDeclaredAnnotations(); } public Annotation[] getDeclaredAnnotations() { return Host.class.getDeclaredAnnotations(); } }
  @Tag("host") static class Host {}
  public static void main(String[] a) throws Exception {
    Count c = new Count(0, 5); c.tryAdvance(x -> System.out.println("first " + x)); System.out.println(c.getExactSizeIfKnown() + " " + c.hasCharacteristics(Spliterator.SIZED)); c.forEachRemaining(x -> System.out.print(x + ",")); System.out.println();
    System.out.println(StreamSupport.stream(new Count(1, 6), false).map(x -> x * x).collect(Collectors.toList()));
    System.out.println(StreamSupport.stream(((Iterable<Integer>) () -> List.of(4, 5).iterator()).spliterator(), false).mapToInt(x -> x).sum());
    Sum s = new Sum(); s.update(new byte[]{1, 2, 3}); s.update(java.nio.ByteBuffer.wrap(new byte[]{4, 5})); System.out.println(s.getValue());
    Ints i = new Ints(); System.out.print(i.next()); i.forEachRemaining((IntConsumer) x -> System.out.print(" " + x)); System.out.println();
    Marked m = new Marked(); System.out.println(m.isAnnotationPresent(Tag.class) + " " + m.getAnnotation(Tag.class).value() + " " + (m.getDeclaredAnnotation(Tag.class) != null));
    Type t = new Type() { public String toString() { return "own"; } }; System.out.println(t.getTypeName());
    Spliterator<String> p = List.of("a", "b", "c", "d").spliterator(), q = p.trySplit(); System.out.println(q.estimateSize() + " " + p.estimateSize()); q.forEachRemaining(System.out::print); p.forEachRemaining(System.out::print); System.out.println();
    System.out.println(IntStream.range(0, 9).takeWhile(x -> x < 4).sum() + " " + IntStream.of(1, 2, 3).dropWhile(x -> x < 2).boxed().toList() + " " + Stream.of(1, 2, 3).<String>mapMulti((x, k) -> { if (x != 2) { k.accept("m" + x); k.accept("n"); } }).toList());
    PrimitiveIterator.OfInt n = IntStream.range(0, 3).iterator(); int z = 0; while (n.hasNext()) z += n.nextInt(); System.out.println(z);
    BitSet b = new BitSet(); b.set(3); b.set(5, 8); System.out.println(b + " " + b.cardinality() + b.nextClearBit(5) + b.length() + " " + Arrays.toString(b.toLongArray()) + b.get(4, 7)); StringJoiner j = new StringJoiner(",", "<", ">"); j.setEmptyValue("none"); System.out.print(j + " "); j.add("a").add("b"); System.out.println(j + " " + j.length());
    System.out.println(Objects.hash(1, "a") + " " + Objects.requireNonNullElse(null, "e") + " " + Objects.checkIndex(1, 2) + " " + Objects.toString(null, "x")); Optional<Integer> o = Optional.of(4); System.out.println(o.filter(x -> x > 5).or(() -> Optional.of(9)).get() + " " + o.stream().count() + o.isEmpty());
    EnumMap<Thread.State, Integer> e = new EnumMap<>(Thread.State.class); e.put(Thread.State.WAITING, 1); e.put(Thread.State.NEW, 2); System.out.println(e + " " + EnumSet.complementOf(EnumSet.of(Thread.State.NEW)).size() + EnumSet.range(Thread.State.NEW, Thread.State.WAITING));
  }
}
