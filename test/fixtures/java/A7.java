import java.lang.reflect.*; import java.util.*;
public class A7 {
  interface Work { void run() throws Throwable; }
  static void t(String n, Work w) { try { w.run(); } catch (Throwable e) { System.out.println(n + " ! " + e.getClass().getName() + ": " + e.getMessage()); } }
  public static void main(String[] args) {
    for (Class<?> c : new Class<?>[]{ Map.class, List.class, AbstractMap.class, HashMap.class, String.class, Integer.class, Runnable.class, Thread.class, Object.class, int.class, String[].class, Thread.State.class, Override.class, Map.Entry.class, Math.class }) {
      t(c.getName() + " m", () -> System.out.println(c.getName() + " " + Modifier.toString(c.getModifiers()) + " " + c.isInterface() + c.isEnum() + c.isArray() + c.isPrimitive() + c.isAnnotation() + c.isMemberClass() + " " + c.getSuperclass() + " " + (c.getEnclosingClass() == null ? "-" : c.getEnclosingClass().getName()) + " " + c.getPackageName()));
      t(c.getName() + " c", () -> System.out.println(c.getDeclaredConstructor().getName()));
    }
    t("sup", () -> System.out.println(Collection.class.isAssignableFrom(ArrayList.class) + "" + Map.class.isAssignableFrom(TreeMap.class) + SortedMap.class.isAssignableFrom(TreeMap.class) + Number.class.isAssignableFrom(Integer.class) + Comparable.class.isAssignableFrom(String.class) + Object.class.isAssignableFrom(int.class)));
    t("ifs", () -> System.out.println(Arrays.toString(ArrayList.class.getInterfaces()) + Arrays.toString(Integer.class.getInterfaces())));
    t("mth", () -> { Method m = String.class.getMethod("substring", int.class, int.class); System.out.println(m.invoke("hello", 1, 3) + m.getName() + m.getReturnType() + m.getParameterCount()); });
    t("mth2", () -> String.class.getMethod("noSuchThing"));
    t("fld", () -> System.out.println(Integer.class.getField("MAX_VALUE").get(null)));
    t("fld2", () -> Integer.class.getField("NOPE"));
    t("gen", () -> System.out.println(ArrayList.class.getGenericSuperclass() + " " + HashMap.class.getGenericSuperclass()));
    t("enc", () -> System.out.println(Class.forName("[I").getSimpleName() + Class.forName("java.util.Map$Entry").getSimpleName() + Class.forName("[Ljava.lang.String;").getComponentType()));
    t("cls", () -> Class.forName("java.util.Nope"));
    t("abs", () -> AbstractMap.class.getDeclaredConstructor().newInstance());
    Runtime.getRuntime().halt(0);
  }
}
