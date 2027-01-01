import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, detectType } from "../core/analyze.js";
import { Dex } from "../core/formats/android-dex.js";
import { findPacker, plainLabel } from "../core/formats/android-known.js";
import { buildApk, buildDex, buildXml, buildZip, LAUNCHER, SMS_FILTER, START } from "./android-kit.js";

const ids = (report) => report.findings.map((f) => f.id).sort();
const MAIN = { name: "Lcom/example/demo/Main;", parent: "Landroid/app/Activity;", methods: [START, ["onCreate(Landroid/os/Bundle;)V", 1, 3, "return-void"]] };
const TOKEN = `1234567890:${"AAdecoyDECOYdecoyDECOYdecoyDECOY012".slice(0, 35)}`;
const receiver = (body) => ({ name: "Lcom/example/demo/Texts;", parent: "Landroid/content/BroadcastReceiver;", methods: [START, ["onReceive(Landroid/content/Context;Landroid/content/Intent;)V", 1, 8, `
  invoke-static {p2} Landroid/provider/Telephony$Sms$Intents;->getMessagesFromIntent(Landroid/content/Intent;)[Landroid/telephony/SmsMessage;
  ${body}
  return-void`]] });
const TEXTS = ["receiver", { name: ".Texts", exported: true }, SMS_FILTER];
const ACTIVITY = ["activity", { name: ".Main" }, LAUNCHER];
const accessibility = (name) => ["service", { name, permission: "android.permission.BIND_ACCESSIBILITY_SERVICE" }, ["meta-data", { name: "android.accessibilityservice", resource: { id: 0x7f010001 } }]];
const CONTROL_FILE = ["res/xml/a.xml", buildXml(["accessibility-service", { canRetrieveWindowContent: true, canPerformGestures: true }])];
const HELPER = { name: "Lcom/example/demo/Helper;", parent: "Landroid/accessibilityservice/AccessibilityService;", methods: [START] };

test("an Android app is recognized without its file ending", async () => {
  const apk = buildApk({ classes: [MAIN], permissions: ["INTERNET", "CAMERA"], label: "Garden notes" });
  assert.equal(detectType("invitation", apk), "Android app");
  const report = await analyze("invitation", apk);
  assert.equal(report.verdict, "nothing");
  const fact = report.facts.find((f) => f.abilities);
  assert.equal(fact.kind, "Android app: Garden notes (com.example.demo)");
  assert.deepEqual(fact.abilities, ["Use the camera", "Use the internet"]);
  assert.ok(report.facts.some((f) => f.kind === "Signed by Demo" && f.signer.length === 64));
});

test("scary permissions alone are not blamed", async () => {
  const report = await analyze("a.apk", buildApk({
    classes: [MAIN, HELPER, receiver("")], permissions: ["INTERNET", "READ_SMS", "RECEIVE_SMS", "SYSTEM_ALERT_WINDOW", "READ_CONTACTS"],
    components: [ACTIVITY, TEXTS, accessibility(".Helper")], files: [CONTROL_FILE], table: ["res/xml/a.xml"],
  }));
  assert.equal(report.verdict, "nothing");
  assert.ok(report.facts.some((f) => f.abilities?.some((a) => /press buttons/.test(a))));
});

test("scrambled names and junk in the manifest are read like a phone does", async () => {
  const report = await analyze("a.apk", buildApk({ classes: [MAIN, receiver(`const-string v1 "https://api.telegram.org/bot${TOKEN}/sendMessage"`)], permissions: ["INTERNET", "RECEIVE_SMS"], components: [ACTIVITY, TEXTS], xml: { scramble: true, junk: true, magic: 0 } }));
  assert.deepEqual(ids(report), ["android-broken", "android-sms-bot", "android-sms-first"]);
  assert.equal(report.verdict, "danger");
});

test("a ZIP that is broken on purpose is opened and reported", async () => {
  for (const manifestZip of [{ flags: 1 }, { method: 0, claim: 0x9602 }, { method: 0, packedSize: 14417 }]) {
    const report = await analyze("a.apk", buildApk({ classes: [MAIN], manifestZip }));
    assert.deepEqual(ids(report), ["android-broken"]);
    assert.equal(report.verdict, "suspicious");
    assert.ok(report.facts.some((f) => f.kind === "Android app: Demo (com.example.demo)"));
  }
});

test("texts that go to a hard-coded Telegram bot are dangerous, also through another class", async () => {
  const settings = { name: "Lcom/example/demo/Settings;", fields: [{ name: "KEY", type: "Ljava/lang/String;", static: true, value: TOKEN }], methods: [START] };
  const report = await analyze("Wedding invitation.apk", buildApk({
    label: "Wedding invitation", classes: [MAIN, settings, receiver("sget-object v1 Lcom/example/demo/Settings;->KEY:Ljava/lang/String;")],
    permissions: ["INTERNET", "RECEIVE_SMS"], components: [ACTIVITY, TEXTS],
  }));
  assert.equal(report.verdict, "danger");
  assert.deepEqual(ids(report), ["android-sms-bot", "android-sms-first"]);
  assert.equal(report.targets[0].label, "Text messages");
  assert.match(report.adviceFor.danger[0], /Don't install/);
});

test("a bot without access to messages is not blamed", async () => {
  const main = { ...MAIN, methods: [START, ["onCreate(Landroid/os/Bundle;)V", 1, 3, `const-string v0 "${TOKEN}"\nreturn-void`]] };
  assert.equal((await analyze("a.apk", buildApk({ classes: [main], permissions: ["INTERNET"] }))).verdict, "nothing");
});

test("names of well-known apps are compared with the maker", async () => {
  assert.equal(plainLabel("Whаts\u200bАpp"), "whatsapp");
  const fake = await analyze("a.apk", buildApk({ classes: [MAIN], label: "Whаts\u200bАpp" }));
  assert.deepEqual(ids(fake), ["android-fake-name"]);
  assert.equal(fake.verdict, "suspicious");
  const main = { ...MAIN, name: "Lcom/whatsapp/Main;" };
  assert.equal((await analyze("a.apk", buildApk({ packageName: "com.whatsapp", classes: [main], label: "WhatsApp" }))).verdict, "nothing");
  assert.deepEqual(ids(await analyze("a.apk", buildApk({ packageName: "com.whatsapp", classes: [main], label: "WhatsApp", signer: "Android Debug" }))), ["android-debug-key", "android-fake-copy"]);
});

test("a fake system app without an icon that controls the screen is dangerous", async () => {
  const report = await analyze("update.apk", buildApk({
    label: "System update", classes: [HELPER], permissions: ["INTERNET"], components: [accessibility(".Helper")], files: [CONTROL_FILE], table: ["res/xml/a.xml"],
  }));
  assert.equal(report.verdict, "danger");
  assert.deepEqual(ids(report), ["android-control", "android-fake-system", "android-no-icon", "android-together"]);
});

test("missing code is a sign, and a known protector is not", async () => {
  const components = [ACTIVITY, ["service", { name: "com.hidden.Worker" }], TEXTS];
  const hidden = await analyze("a.apk", buildApk({ classes: [HELPER], components }));
  assert.deepEqual(ids(hidden), ["android-hidden-code"]);
  const locked = await analyze("a.apk", buildApk({ classes: [HELPER], components, files: [["lib/arm64-v8a/libjiagu.so", "x"]] }));
  assert.equal(locked.verdict, "unreadable");
  assert.ok(locked.facts.some((f) => f.protector === "360 Jiagu"));
});

test("an app that carries and installs another app is suspicious, and the inner app is checked too", async () => {
  const inner = buildApk({ packageName: "com.metasploit.stage", classes: [{ name: "Lcom/metasploit/stage/Payload;", methods: [START] }], components: [] });
  const installer = { ...MAIN, methods: [START, ["onCreate(Landroid/os/Bundle;)V", 1, 3, 'const-string v0 "application/vnd.android.package-archive"\nreturn-void']] };
  const outer = (content) => buildApk({ classes: [installer], permissions: ["REQUEST_INSTALL_PACKAGES"], files: [["assets/data.bin", content]] });
  const plain = await analyze("a.apk", outer(buildApk({ classes: [MAIN] })));
  assert.deepEqual(ids(plain), ["android-carries-app"]);
  const bad = await analyze("a.apk", outer(inner));
  assert.equal(bad.verdict, "danger");
  assert.ok(ids(bad).includes("family-Metasploit"));
});

test("bundles and parts of apps are handled", async () => {
  const base = buildApk({ classes: [MAIN], label: "Garden notes" });
  const part = buildZip([["AndroidManifest.xml", buildXml(["manifest", { package: "com.example.demo", split: "config.xhdpi" }, ["application", { hasCode: false }]])], ["resources.arsc", ""]]);
  const bundle = await analyze("garden.xapk", buildZip([["manifest.json", "{}"], ["config.xhdpi.apk", part], ["com.example.demo.apk", base]]));
  assert.equal(bundle.type, "Android app");
  assert.equal(bundle.verdict, "nothing");
  assert.ok(bundle.facts.some((f) => /Garden notes/.test(f.kind)));
  const alone = await analyze("config.xhdpi.apk", part);
  assert.equal(alone.verdict, "unreadable");
  assert.match(alone.limits[0], /only a part of an app/);
});

test("the code reader finds classes, methods and texts", () => {
  const dex = new Dex(buildDex([MAIN, receiver('const-string v1 "h\u00e9llo \u4e16"')]));
  assert.equal(dex.classDefs.count, 2);
  const info = dex.classInfo(1);
  assert.equal(info.parent, "Landroid/content/BroadcastReceiver;");
  const seen = [];
  for (const m of dex.members(info.dataOffset).virtual) dex.walk(m.code, (op, at) => { if (op === 0x1a) seen.push(dex.string(dex.view.getUint16(at + 2, true))); });
  assert.deepEqual(seen, ["h\u00e9llo \u4e16"]);
});

test("damaged apps never crash the check", async () => {
  const apk = buildApk({ classes: [MAIN, receiver("")], permissions: ["RECEIVE_SMS"], components: [ACTIVITY, TEXTS], manifestZip: { method: 0 } });
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 250; i++) {
    const copy = apk.slice(0, i % 5 ? apk.length : random(apk.length));
    for (let n = 0; n < 6 && copy.length; n++) copy[random(copy.length)] = random(256);
    const report = await analyze("broken.apk", copy);
    assert.ok(["nothing", "suspicious", "unreadable", "danger"].includes(report.verdict));
  }
});

test("a borrowed Google name together with text message rights is suspicious", async () => {
  const build = (packageName, permissions) => analyze("a.apk", buildApk({ classes: [MAIN], packageName, permissions, components: [ACTIVITY] }));
  const bad = await build("com.google.update", ["INTERNET", "SEND_SMS"]);
  assert.ok(ids(bad).includes("android-borrowed-package"));
  assert.equal(bad.verdict, "suspicious");
  assert.ok(!ids(await build("com.google.zxing.client", ["INTERNET", "CAMERA"])).includes("android-borrowed-package"));
  assert.ok(!ids(await build("com.example.sms", ["INTERNET", "SEND_SMS"])).includes("android-borrowed-package"));
});

test("an app where you type in your own bot or name server is not blamed", async () => {
  const sender = receiver(`const-string v1 "https://api.telegram.org/bot%s/sendMessage"\nconst-string v2 "https://cloudflare-dns.com/dns-query"`);
  const report = await analyze("a.apk", buildApk({ classes: [MAIN, sender], permissions: ["INTERNET", "RECEIVE_SMS", "READ_SMS"], components: [ACTIVITY, ["receiver", { name: ".Texts", exported: true }, ["intent-filter", {}, ["action", { name: "android.provider.Telephony.SMS_RECEIVED" }]]]] }));
  assert.equal(report.verdict, "nothing");
  assert.deepEqual(report.channels, []);
});

test("a rebuilt Google service with plug-ins is at most suspicious", async () => {
  const loader = { ...MAIN, name: "Lcom/google/android/gms/Main;", methods: [START, ["onCreate(Landroid/os/Bundle;)V", 1, 3, "const/4 v0 0\ninvoke-static {v0} Ldalvik/system/DexFile;->loadDex(Ljava/lang/String;)Ldalvik/system/DexFile;\nreturn-void"]] };
  const report = await analyze("a.apk", buildApk({ packageName: "com.google.android.gms", classes: [loader], permissions: ["INTERNET", "RECEIVE_SMS", "SEND_SMS", "READ_SMS"], components: [["activity", { name: "com.google.android.gms.Main" }, LAUNCHER]], label: "Services" }));
  assert.notEqual(report.verdict, "danger");
  assert.ok(!ids(report).includes("android-together"));
});

test("more protectors are known by their own files, and look-alikes are not", () => {
  const found = (name) => findPacker(["classes.dex", name])?.name;
  assert.deepEqual(["lib/arm64-v8a/libtprt.so", "assets/main000/libvdog.so", "lib/armeabi-v7a/libnpprotect.so", "assets/ijiami.ajm", "lib/arm64-v8a/libnshelper.so"].map(found), ["Tencent TPRT", "VDog", "NP Manager", "Ijiami", "NetEase Yidun"]);
  assert.deepEqual(["lib/arm64-v8a/libmytprt.so", "assets/libvdog.so", "assets/notes/ijiami.ajm", "lib/arm64-v8a/libnpm.so"].map(found), [undefined, undefined, undefined, undefined]);
});
