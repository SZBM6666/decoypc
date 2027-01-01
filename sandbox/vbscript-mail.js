import { Com } from "./com-object.js";

const FRIENDS = ["Anna", "Ben", "Clara", "David", "Eva"].map((name) => ({ name, address: `${name.toLowerCase()}@friends.example` }));
const text = (value) => (value === null || value === undefined ? "" : String(value));

function numbered(list, name = (item) => item.get?.("Name")) {
  const pick = (key) => (/^\d+$/.test(text(key)) ? list[Number(key) - 1] : list.find((item) => text(name(item)).toLowerCase() === text(key).toLowerCase())) ?? null;
  const made = new Com("Items", { get Count() { return list.length; }, Item: pick, GetFirst: () => list[0] ?? null, GetNext: () => null }, { get: pick });
  made.items = list;
  return made;
}

export function mailProgram(session) {
  const { pc } = session, told = new Set();
  const readBook = () => { if (!told.has("book")) { told.add("book"); pc.log("spy", "Read the addresses of your contacts", "Outlook", 1); } };
  const person = ({ name, address }) => new Com("AddressEntry", { Name: name, Address: address }, { get: () => name });
  const contact = ({ name, address }) => new Com("ContactItem", { FullName: name, FirstName: name, LastName: "", Email1Address: address, Email1DisplayName: name, Class: 40, MessageClass: "IPM.Contact" }, { get: () => name });
  const book = () => { readBook(); return numbered(FRIENDS.map(person)); };
  const list = () => new Com("AddressList", { Name: "Contacts", get AddressEntries() { return book(); } }, { get: () => "Contacts" });
  const letter = () => {
    const people = [], added = [];
    const mail = new Com("MailItem", { To: "", CC: "", BCC: "", Subject: "", Body: "", HTMLBody: "", Importance: 1, DeleteAfterSubmit: false, Class: 43, Save: () => null, Display: () => null, Close: () => null, Delete: () => null, Send: () => {
      const to = [mail.get("To"), mail.get("CC"), mail.get("BCC"), ...people].map(text).filter(Boolean).join("; ");
      const own = added.some((path) => isOwn(session, path)), known = FRIENDS.filter((f) => to.toLowerCase().includes(f.address) || people.some((p) => text(p) === f.name)).length;
      pc.send(`MAIL ${to}`, [mail.get("Subject"), mail.get("Body"), mail.get("HTMLBody"), ...added.map((path) => path.split("\\").pop())].map(text).join("\n"));
      for (const path of added) { const file = pc.lookup(path); if (file?.decoy) { pc.open(file); pc.send(`MAIL ${to}`, file.data); } }
      if (own && known) pc.log("spread", "Mailed itself to the people in your address book", to, 4);
      return null;
    } });
    mail.members.set("recipients", { name: "Recipients", value: new Com("Recipients", { get Count() { return people.length; }, Add: (who) => { people.push(text(who)); return new Com("Recipient", { Name: text(who), Type: 1, Resolve: () => true }); }, ResolveAll: () => true }) });
    mail.members.set("attachments", { name: "Attachments", value: new Com("Attachments", { get Count() { return added.length; }, Add: (path) => { added.push(session.resolve(text(path), "C:\\Users\\demo\\Downloads")); return null; } }) });
    return mail;
  };
  const folder = (kind) => new Com("Folder", { Name: kind === 10 ? "Contacts" : "Inbox", get Items() { if (kind === 10) { readBook(); return numbered(FRIENDS.map(contact)); } return numbered([]); }, get Folders() { return numbered([]); } });
  const space = new Com("NameSpace", { Logon: () => null, get AddressLists() { return numbered([list()]); }, GetDefaultFolder: (kind) => folder(Number(kind)), get Folders() { return numbered([folder(6), folder(10)]); }, CurrentUser: new Com("Recipient", { Name: "demo", Address: "demo@home.example" }), GetGlobalAddressList: () => list() });
  return new Com("Outlook.Application", { Name: "Outlook", Version: "16.0.0.1", GetNamespace: () => space, get Session() { return space; }, CreateItem: (kind) => (Number(kind) === 0 || kind === undefined ? letter() : contact(FRIENDS[0])), Quit: () => null, ActiveExplorer: () => null }, { get: () => "Outlook" });
}

function isOwn(session, path) {
  const { pc } = session, own = pc.lookup(pc.program)?.data, sent = pc.lookup(path)?.data;
  if (pc.normalize(path).toLowerCase() === pc.program.toLowerCase()) return true;
  return Boolean(own?.length && sent?.length === own.length && sent.every((b, i) => b === own[i]));
}
