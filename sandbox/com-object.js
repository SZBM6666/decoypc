export class Blank {
  constructor(name) { this.name = name; }
}
export class Trouble extends Error {
  constructor(message, number = 0x80004005) { super(message); this.number = number; }
}

export class Com {
  constructor(name, members, item = null) {
    this.name = name; this.item = item; this.members = new Map();
    for (const [key, value] of Object.entries(Object.getOwnPropertyDescriptors(members))) this.members.set(key.toLowerCase(), value.get || value.set ? { name: key, get: value.get, set: value.set } : typeof value.value === "function" ? { name: key, call: value.value } : { name: key, value: value.value });
    this.self = members;
  }
  has(name) { return this.members.has(name.toLowerCase()); }
  get(name, args = []) {
    const found = this.members.get(name.toLowerCase());
    if (!found) return this.loose ? this.loose(name, args) : undefined;
    if (found.call) return found.call.apply(this.self, args);
    const value = found.get ? found.get.call(this.self) : found.value;
    return args.length && value instanceof Com && value.item ? value.item.get(...args) : value;
  }
  set(name, value, args = []) {
    const found = this.members.get(name.toLowerCase());
    if (args.length && found?.call && name.toLowerCase() === "item" && this.item?.set) { this.item.set(...args, value); return; }
    if (args.length) { const inner = this.get(name); if (inner instanceof Com && inner.item?.set) inner.item.set(...args, value); return; }
    if (!found) this.members.set(name.toLowerCase(), { name, value }); else if (found.set) found.set.call(this.self, value); else if (!found.get && !found.call) found.value = value;
  }
  call(name, args) { return this.get(name, args); }
  toString() { const value = this.item?.get(); return value === undefined || value === null || value === this ? "" : String(value); }
}
