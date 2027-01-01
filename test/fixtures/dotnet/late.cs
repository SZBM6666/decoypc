using System;
using System.Collections;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Collections.Specialized;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Web.Script.Serialization;
using System.Xml;
using System.Xml.Linq;

[AttributeUsage(AttributeTargets.All, AllowMultiple = true)]
class NoteAttribute : Attribute { public string[] Words; public Type Kind; public int Level { get; set; } public NoteAttribute(params string[] words) { Words = words; } }

[DataContract]
class Card
{
    [DataMember(Name = "card_name")] public string Name { get; set; }
    [DataMember(Name = "n")] public int Count;
    [IgnoreDataMember] public string Hidden = "no";
}
class Plain { public string First { get; set; } public int[] Rest; [ScriptIgnore] public string Secret { get; set; } }
class Doubler : StreamWriter
{
    public int Lines;
    public Doubler(Stream s) : base(s) { }
    public override void WriteLine(string value) { Lines++; base.WriteLine(value + value); }
    public override void Write(string value) { base.Write("[" + value + "]"); }
}
class Holder
{
    public string Name<T>() { return typeof(T).Name; }
    public T Same<T>(T one, List<T> more) { return more.Count > 0 ? more[0] : one; }
    public string Pick(int a) { return "int"; }
    public string Pick(string a) { return "text"; }
}
static class Program
{
    [DllImport("kernel32.dll")] static extern void Sleep(UIntPtr time);
    [Note("a", "b", Kind = typeof(Card), Level = 3)] static void Marked() { }
    static void Main()
    {
        dynamic holder = new Holder();
        Console.WriteLine((string)holder.Name<Dictionary<string, int>>());
        Console.WriteLine((int)holder.Same(1, new List<int> { 7 }));
        Console.WriteLine((string)holder.Same("x", new List<string>()));
        Console.WriteLine((string)holder.Pick(4) + (string)holder.Pick("4"));
        var note = (NoteAttribute)typeof(Program).GetMethod("Marked", BindingFlags.NonPublic | BindingFlags.Static).GetCustomAttributes(typeof(NoteAttribute), false)[0];
        Console.WriteLine(string.Join("+", note.Words) + " " + note.Kind.Name + " " + note.Level);
        var script = new JavaScriptSerializer();
        Console.WriteLine(script.Serialize(new Plain { First = "one", Rest = new[] { 1, 2 }, Secret = "s" }));
        var plain = script.Deserialize<Plain>("{\"first\":\"two\",\"Rest\":[4,5,6]}");
        Console.WriteLine(plain.First + plain.Rest.Length);
        var json = new DataContractJsonSerializer(typeof(Card));
        var card = (Card)json.ReadObject(new MemoryStream(Encoding.UTF8.GetBytes("{\"card_name\":\"ace\",\"n\":5,\"Hidden\":\"yes\"}")));
        Console.WriteLine(card.Name + card.Count + (card.Hidden ?? "null"));
        var held = new MemoryStream(); json.WriteObject(held, new Card { Name = "k", Count = 2 });
        Console.WriteLine(Encoding.UTF8.GetString(held.ToArray()));
        var stream = new MemoryStream(); var writer = new Doubler(stream); writer.WriteLine("ab"); writer.Write("c"); writer.Flush();
        Console.WriteLine(Encoding.UTF8.GetString(stream.ToArray()).Trim() + " " + writer.Lines);
        var list = new ObservableCollection<int>();
        list.CollectionChanged += (s, e) => Console.Write(e.Action + ":" + (e.NewItems == null ? "-" : e.NewItems[0].ToString()) + ":" + (e.OldItems == null ? "-" : e.OldItems[0].ToString()) + ":" + e.NewStartingIndex + ":" + e.OldStartingIndex + " ");
        list.Add(3); list.Insert(0, 4); list[1] = 9; list.Move(0, 1); list.RemoveAt(0); list.Clear(); Console.WriteLine();
        var node = XElement.Parse("<a xmlns:q='urn:q'><q:b c='1'>x</q:b><?go fast?></a>");
        Console.WriteLine(XNamespace.Xmlns.NamespaceName + " " + node.ToString(SaveOptions.DisableFormatting));
        var text = new StringBuilder(); using (var w = XmlWriter.Create(text, new XmlWriterSettings { OmitXmlDeclaration = true })) node.WriteTo(w);
        Console.WriteLine(text);
        try { new System.Configuration.AppSettingsReader().GetValue("none", typeof(string)); } catch (InvalidOperationException) { Console.WriteLine("no such setting"); }
        using (var picture = new Bitmap(20, 20)) using (var g = Graphics.FromImage(picture)) using (var format = new StringFormat())
        { format.SetMeasurableCharacterRanges(new[] { new CharacterRange(0, 1), new CharacterRange(1, 1) }); Console.WriteLine(g.MeasureCharacterRanges("ab", SystemFonts.DefaultFont, new RectangleF(0, 0, 20, 20), format).Length); }
        Sleep((UIntPtr)3UL);
        try { Enum.Parse(typeof(DayOfWeek), null); } catch (ArgumentNullException e) { Console.WriteLine(e.ParamName); }
        Console.WriteLine(Enum.IsDefined(typeof(DayOfWeek), 9) + " " + Enum.IsDefined(typeof(DayOfWeek), "Monday"));
        Console.WriteLine(Convert.ToString((object)typeof(Holder).GetMethod("Same").MakeGenericMethod(typeof(int)).ReturnType.Name));
    }
}
