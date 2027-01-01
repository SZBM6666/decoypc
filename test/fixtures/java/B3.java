import java.lang.annotation.*; import java.lang.reflect.*; import java.util.*;
public class B3 {
  @Retention(RetentionPolicy.RUNTIME) @interface Hook { String name() default "none"; int order() default 0; Class<?> type() default Object.class; String[] tags() default {}; }
  @Retention(RetentionPolicy.RUNTIME) @Inherited @interface Kept { }
  @interface Hidden { }
  @Kept @Hidden static class Base { @Hook(name = "b", order = 2, tags = {"x", "y"}) public void two() { System.out.println("two"); } @Hook public void one() { System.out.println("one"); } public void none() {} @Hook(name = "f") public String text = "t"; public void args(@Hook(name = "p") String s, int i) {} }
  static class Child extends Base {}
  public static void main(String[] a) throws Exception {
    Method[] all = Base.class.getDeclaredMethods(); Arrays.sort(all, Comparator.comparing(Method::getName));
    for (Method m : all) { StringBuilder b = new StringBuilder(m.getName()); for (Annotation n : m.getAnnotations()) if (n instanceof Hook h) b.append(" ").append(h.name()).append(h.order()).append(h.tags().length).append(h.type().getSimpleName()).append(n.annotationType().getSimpleName()); System.out.println(b); }
    List<Method> run = new ArrayList<>(); for (Method m : all) if (m.isAnnotationPresent(Hook.class)) run.add(m); run.sort(Comparator.comparingInt(m -> m.getAnnotation(Hook.class).order())); for (Method m : run) m.invoke(new Child());
    System.out.println(Base.class.getAnnotations().length + " " + Child.class.isAnnotationPresent(Kept.class) + " " + Child.class.getDeclaredAnnotations().length + " " + Child.class.getAnnotations().length);
    Field f = Child.class.getField("text"); System.out.println(f.getAnnotations().length + f.getAnnotation(Hook.class).name() + f.get(new Child()));
    System.out.println(Base.class.getMethod("args", String.class, int.class).getParameterAnnotations().length + " " + ((Hook) Base.class.getMethod("args", String.class, int.class).getParameterAnnotations()[0][0]).name());
    System.out.println(Hook.class.isAnnotation() + " " + Hook.class.getMethod("name").getDefaultValue() + " " + Hook.class.getDeclaredMethods().length);
    Object p = Proxy.newProxyInstance(B3.class.getClassLoader(), new Class<?>[]{Runnable.class, Comparable.class}, (o, m, x) -> { System.out.print(m.getName() + (x == null ? 0 : x.length) + " "); return m.getReturnType() == int.class ? 5 : null; }); ((Runnable) p).run(); System.out.println(((Comparable<Object>) p).compareTo("z") + " " + Proxy.isProxyClass(p.getClass()));
    Constructor<?> c = Child.class.getDeclaredConstructor(); System.out.println(c.newInstance().getClass().getName() + " " + c.getParameterCount() + Modifier.toString(Base.class.getMethod("one").getModifiers()) + " " + Modifier.isStatic(Base.class.getModifiers()));
    Object arr = Array.newInstance(int.class, 3); Array.setInt(arr, 1, 7); System.out.println(Array.getLength(arr) + " " + Array.get(arr, 1) + " " + arr.getClass().getComponentType()); System.out.println(int[][].class.getName() + " " + String[].class.getSimpleName() + " " + Map.Entry.class.getName() + " " + Map.Entry.class.getCanonicalName() + " " + B3.class.getPackageName().isEmpty());
    try { Base.class.getMethod("missing"); } catch (NoSuchMethodException e) { System.out.println(e.getMessage()); } try { Class.forName("no.Such"); } catch (ClassNotFoundException e) { System.out.println(e.getMessage()); } try { Base.class.getMethod("two").invoke(null); } catch (NullPointerException e) { System.out.println("npe"); }
    System.out.println(Arrays.toString(Child.class.getMethod("args", String.class, int.class).getGenericParameterTypes()) + " " + Base.class.getMethod("args", String.class, int.class));
  }
}
