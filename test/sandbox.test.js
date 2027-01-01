import { argumentsOf } from "../sandbox/mangled.js";
import { ordinalName } from "../sandbox/ordinals.js";
import { rootKey, rootSubject } from "../sandbox/tls.js";
import { KNOWN_KEY, KNOWN_NAME, trustOurRoot } from "../sandbox/trust.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInFakePc } from "../sandbox/run.js";
import { FakePc, REPLY, judge } from "../sandbox/pc.js";
import { contentFor } from "../sandbox/servers.js";
import { DECOYS } from "../sandbox/decoys.js";
import { perform } from "../sandbox/commands.js";
import { readCabinet, unfold } from "../sandbox/cabinet.js";
import { readZip } from "../sandbox/downloads.js";
import { zip } from "./files-kit.js";

const fixture = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}.bin`, import.meta.url)));
const run = (name, bits, options) => runInFakePc(`${name}.exe`, fixture(name + bits), options);
const titles = (result) => result.events.map((e) => e.title);
const both = (name, check) => { for (const bits of [64, 32]) test(`${name[1]} (${bits} bit)`, async () => check(await run(name[0], bits), bits)); };

both(["thief", "a thief that searches folders and sends browser passwords is dangerous"], (result) => {
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "danger");
  assert.ok(result.leaks.some((l) => l.label === "passwords saved in Opera" && l.destination.includes("collect.example.invalid")));
});

both(["unpack", "code that unpacks itself in memory runs to its end"], (result) => {
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
  assert.match(result.output, /answer 42/);
});

both(["parent", "a started program runs in the same fake PC and answers through a pipe"], (result) => {
  assert.equal(result.verdict, "nothing");
  assert.match(result.output, /heard \[child says hello from \d+\] code 7/);
  assert.equal(result.children.length, 1);
});

both(["runpe", "code hidden inside another program is followed to the decoy it opens"], (result) => {
  assert.equal(result.verdict, "danger");
  assert.match(result.output, /payload read 40/);
  assert.ok(result.opened.some((o) => o.label === "a crypto wallet"));
});

both(["spy", "a program that saves what you type is reported"], (result) => {
  assert.equal(result.verdict, "suspicious");
  assert.ok(titles(result).includes("Saved the keys that you typed"));
});

both(["hashes", "functions found by their hash still work"], (result) => {
  assert.equal(result.verdict, "suspicious");
  assert.ok(titles(result).includes("Downloaded a program and started it"));
});

both(["chain", "a server address taken from a blockchain is followed"], (result) => {
  assert.equal(result.verdict, "danger");
  assert.ok(titles(result).includes("Took the address of its server from a blockchain"));
});

both(["clipper", "a swapped crypto address is dangerous"], (result) => assert.equal(result.verdict, "danger"));

both(["tricks", "exceptions, self-changing code and long waits work as on a real PC"], (result) => {
  assert.equal(result.verdict, "nothing");
  assert.match(result.output, /caught 15 word abcd waited 1 cpu .*Intel/);
});

both(["evades", "looking for a virtual machine and calling the kernel directly is suspicious"], (result) => {
  assert.equal(result.verdict, "suspicious");
  assert.match(result.output, /machine 0 closed 0/);
});

for (const bits of [64, 32]) {
  test(`a program that another program writes and starts counts (${bits} bit)`, async () => {
    const result = await run("dropper", bits, { files: [{ name: "C:\\Users\\demo\\Downloads\\payload.dat", bytes: fixture(`thief${bits}`) }] });
    assert.equal(result.verdict, "danger");
    assert.equal(result.children.length, 1);
    assert.equal(titles(result).filter((t) => t === "Put its own program into the Windows folder and started it").length, 1);
    assert.ok(result.leaks.length > 0);
  });

  test(`a library is started and each of its functions gets a turn (${bits} bit)`, async () => {
    const result = await runInFakePc("service.dll", fixture(`service${bits}`));
    assert.equal(result.verdict, "danger");
    assert.match(result.output, /attached\nalpha\nbeta\ncollect {2}1\nsent \d+/);
  });

  test(`a library that rundll32 starts runs as its own program (${bits} bit)`, async () => {
    const result = await run("runner", bits, { files: [{ name: "C:\\Users\\demo\\Downloads\\service.dll", bytes: fixture(`service${bits}`) }] });
    assert.equal(result.verdict, "danger");
    assert.match(result.output, /attached\ncollect now 1\nsent \d+/);
    assert.doesNotMatch(result.output, /alpha/);
  });
}

test("an ordinary C program has no findings", async () => {
  const result = await run("plain", 64);
  assert.equal(result.verdict, "nothing");
  assert.match(result.output, /sum 5\.1774 arguments 1/);
});

test("a DLL beside the program is really loaded", async () => {
  const result = await run("loader", 64, { files: [{ name: "library.dll", bytes: fixture("library64") }] });
  assert.match(result.output, /library answers 42/);
  assert.match((await run("loader", 64)).output, /no library 126/);
});

both(["counts", "long counting loops are skipped with exact results"], (result) => {
  assert.equal(result.ended, "finished");
  assert.equal(result.output.trim(), "a 187202226\nb 400000000 0 786383\nc 993\nd 3294967291\ne 1259693985 3785636736");
});

both(["bigmem", "very large memory blocks can be filled and freed again and again"], (result) => {
  assert.equal(result.ended, "finished");
  assert.match(result.output, /turn 2 5 7 1000 1\s+small 1 9 1/);
});

both(["copies", "copying, filling and comparing memory gives exact results"], (result) => assert.match(result.output, /tests 3000 bad 0/));

both(["locks", "four threads share a lock and keep their own slots"], (result) => assert.match(result.output, /total 120000 clash 0 wrong 0 try 0 fls 1/));

both(["checks", "low memory, screen size, empty device and Windows name are answered"], (result) => {
  assert.equal(result.output.trim(), "low 0 1\nscreen 1920 1080\nempty 1 6\nbrand 1");
  assert.ok(titles(result).includes("Took a picture of the screen"));
  assert.equal(result.verdict, "nothing");
});

both(["fills", "repeated string instructions fill and copy exactly, up to a closed page"], (result) => {
  assert.equal(result.output.trim(), "four 300235c5 0 0\ntwo f7414ca9\ncopy 4a91daf5 1\ndown 3687444b\nrepeat 95b6b1ef\nfault 0\none 9a42b1fe\nlast 19 19");
});

both(["clears", "loops that clear memory byte by byte give exact results"], (result) => {
  assert.match(result.output, /^bytes 47aa8245 40 0\npointer 6e27c236\nwords eb021045\ntwo afc52b85\noverlap 38332295\nown limit 800003 /);
  assert.match(result.output, /fault 0\nshut 67d102c5\s*$/);
});

both(["windows", "window and screen lists, error modes and administrator rights are answered"], (result) => {
  const told = (rights) => `windows 1 1 screens 1\nmodes 0 1024 1 0\nthread 0 32768 0\nrights ${rights} admin`;
  assert.equal(result.output.trim(), `${told(0)}\n${told(1)}`);
  assert.equal(result.verdict, "nothing");
});

both(["lists", "lists of keys, values and users come to an end"], (result) => {
  assert.equal(result.output.trim(), "keys 1 1\nvalues 2 0 Windows 10 Pro\nusers 0 0 1");
});

both(["signed", "signatures are really checked, wrong ones are refused"], (result) => {
  assert.equal(result.output.trim(), "md5 1 -1\nsha256 1 -1");
});

both(["converts", "short text conversions give the same results on the fast and the normal path"], (result) => {
  assert.equal(result.output.trim(), "total c843d9b4 99");
});

both(["helper", "a helper program is started once, also when its command names the first program"], (result) => {
  assert.equal(result.output.trim(), "started 1 runs 1");
  assert.ok(titles(result).includes("Started another program") && !titles(result).includes("Started itself again"));
});

both(["controls", "text fields, check boxes and lists keep what is put into them"], (result) => {
  assert.equal(result.output.trim(), "edit 21 C:\\Program Files\\Tool\nedit 8 D:\\\ncheck 1\nlist 3 1 1 two");
});

both(["pictures", "bitmaps are described with their real size, depth and pixels"], (result) => {
  assert.equal(result.output.trim(), "whole 1 1\nshape 5 7 16 24\nheader 40 5 24 112\nshort 1 1\nmask 1 4 1");
});

both(["taskbar", "the taskbar button works and impossible memory rights are refused"], (result) => {
  assert.equal(result.output.trim(), "bar 0 0 0 1234\nguard only 0 87 7 k\nfine 1 4\nalloc 0 87 1");
});

both(["letters", "two programs talk with window messages and windows never share a number"], (result) => {
  assert.equal(result.output.trim(), "heard hello 1063 windows 1");
});

test("a program named after its own hash gets an everyday name", async () => {
  const { events } = await runInFakePc(`${"0123456789abcdef".repeat(4)}.exe`, fixture("helper64"));
  assert.ok(events.some((event) => event.detail.includes("Downloads\\Setup.exe")));
  assert.ok(!events.some((event) => event.detail.includes("0123456789abcdef")));
});

both(["pool", "thread pool work, timers and waits run on their own threads"], (result) => {
  assert.equal(result.output.trim(), "timer 0 1 0\nwork 20\nwait 10\nqueue 1");
  assert.equal(result.ended, "finished");
});

both(["ports", "completion packets, waiting reads, socket names and folder lists behave like Windows"], (result) => {
  assert.equal(result.output.trim(), "packet 0 0 1 1\nkey 1\nnames -1 1 1\nread -1 997 0 1 1\nfolder 1 1 18");
  assert.equal(result.ended, "finished");
});

both(["maths", "every thread starts with the usual maths settings, and old wcstok takes two values"], (result) => {
  assert.equal(result.output.trim(), "state 1f80027f 1f80027f\nmaths 1 1000\nwords 1 1 1 1");
});

both(["glance", "a small look into another program is not suspicious"], (result) => {
  assert.equal(result.output.trim(), "read 1 1");
  assert.equal(result.verdict, "nothing");
});

both(["search", "text search instructions find words that cross a 16 byte border"], (result) => {
  assert.equal(result.output.trim(), "wrong 0 late 1");
});

both(["cppthief", "a C++ program that uses the Visual Studio runtime is followed to the end"], (result) => {
  assert.equal(result.ended, "finished");
  assert.match(result.output, /key 1\n53514c69746520666f726d6174203300 \d+\n/);
  assert.match(result.output, /caught invalid stoi argument\nlater\n\d{4}-\d\d-\d\d 0\.667\nsent\n$/);
  assert.equal(result.verdict, "danger");
  assert.ok(result.leaks.some((leak) => leak.label === "saved browser passwords"));
});

both(["answers", "a native program gets the text and the code of the commands that it starts"], (result) => {
  assert.equal(result.ended, "finished");
  assert.match(result.output, /popen \[desktop-demo\\demo\n\]closed 0\nsystem 0\n/);
  assert.match(result.output, /pipe \d+ bytes code 0 \[DESKTOP-DEMO\r\n[\s\S]*HomeNet/);
  assert.match(result.output, /server got ping\nclient got pong!\nafter close 0 109\nnul 1\noverlapped 2 MZ\npast end 0 38\n$/);
  assert.ok(!titles(result).includes("Tried to talk to a driver or a disk directly"));
});

both(["secure", "a program can use the encrypted connections that Windows offers"], (result) => {
  assert.equal(result.ended, "finished");
  assert.match(result.output, /hello 90312 1\nready 0 certificate 1\nsealed 0\nanswer HTTP\/1\.1 200\n$/);
  assert.ok(result.events.some((e) => e.kind === "network" && e.detail === "GET https://secure.example/hello"));
});

both(["poll", "sockets can be watched through the socket driver, as Rust programs do"], (result) => {
  assert.equal(result.ended, "finished");
  assert.match(result.output, /writable 4 key 7 same 1\nearly -1 10035\npending 103\ncancel 0\ncancelled c0000120\nreadable 1 HTTP\/1\.1 200\n/);
  assert.match(result.output, /read through then 0\nstarted "C:\\Windows\\System32\\explorer\.exe" none 0\n$/);
  assert.ok(!titles(result).includes("Read the memory of another program"));
});

test("a program that brings its own list of trusted roots trusts the fake server", () => {
  const heap = new Uint8Array(4096), start = 0x400000, m = { regions: [{ start, end: start + 4096, host: 0, kind: "image" }], uc: { HEAPU8: heap }, write: (at, data) => heap.set(data, at - start) };
  heap.set(KNOWN_NAME, 100); heap.set(KNOWN_KEY, 300);
  trustOurRoot(m);
  assert.deepEqual(heap.slice(100, 100 + KNOWN_NAME.length), rootSubject());
  assert.deepEqual(heap.slice(300, 300 + KNOWN_KEY.length), rootKey());
});

both(["buttons", "a program that waits for a person gets its buttons pressed and its own language"], (result) => {
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
  assert.equal(result.output, "own language\nagreed 1\nnext 77\nUnpack into C:\\Tools\nasked 7\nworked\nprogress 1\nend\n");
});

test("a signed driver that comes with the program is ordinary, any other driver is a warning", async () => {
  const plain = fixture("driver64"), signed = new Uint8Array(plain.length + 512), view = new DataView(signed.buffer);
  signed.set(plain);
  const header = view.getUint32(60, true);
  view.setUint32(header + 24 + 112 + 32, plain.length, true); view.setUint32(header + 24 + 112 + 36, 512, true);
  signed[plain.length + 8] = 0x30;
  for (const bits of [64, 32]) for (const [files, verdict] of [[[{ name: "filter.sys", bytes: signed }], "nothing"], [[{ name: "filter.sys", bytes: plain }], "suspicious"], [[], "suspicious"]]) {
    const result = await run("driver", bits, { files });
    assert.match(result.output, /step 1[56]\nservice 1\n/);
    assert.equal(result.verdict, verdict);
  }
});

test("an unpacked driver is ordinary only when the makers of the program and of the driver are both confirmed", async () => {
  const { noteDriver, settleDrivers } = await import("../sandbox/makers.js");
  const program = Uint8Array.of(1), driver = Uint8Array.of(2), place = "C:\\ProgramData\\Tool\\probe.sys";
  const judged = async (known, { libraries = [], unpacked = driver, times = 1 } = {}) => {
    const pc = new FakePc("tool.exe");
    if (unpacked) pc.files.set(place.toLowerCase(), { path: place, data: unpacked });
    for (let i = 0; i < times; i++) noteDriver({ pc, m: { bytes: program, libraries: new Set(libraries) } }, `\\??\\${place}`, `probe = ${place}`);
    await settleDrivers(pc, async (bytes) => known.includes(bytes[0]));
    return judge(pc);
  };
  assert.equal(await judged([1, 2]), "nothing");
  assert.equal(await judged([1, 2], { times: 2 }), "nothing");
  assert.equal(await judged([1]), "suspicious");
  assert.equal(await judged([2]), "suspicious");
  assert.equal(await judged([1, 2], { libraries: ["helper.dll"] }), "suspicious");
  assert.equal(await judged([1, 2], { unpacked: null }), "suspicious");
  assert.equal(await (async () => { const pc = new FakePc("tool.exe"); noteDriver({ pc, m: { bytes: fixture("driver64"), libraries: new Set() } }, place, "probe"); await settleDrivers(pc); return judge(pc); })(), "suspicious");
});

test("hiding from security tools counts only together with sent data, and never as proof", () => {
  const judged = (...events) => { const pc = new FakePc("tool.exe"); for (const [kind, title, detail = "", severity = 1] of events) pc.log(kind, title, detail, severity); return judge(pc); };
  const calls = ["evasion", "Used direct system calls to avoid security tools", "", 2], fresh = ["evasion", "Opened a core Windows file, a known way around security tools", "ntdll.dll"];
  const sends = ["network", "Tried to send data", "POST https://licence.example/check"], looks = ["network", "Tried to connect", "GET https://licence.example/version"];
  assert.equal(judged(calls, fresh, sends), "suspicious");
  assert.equal(judged(calls, fresh, looks), "nothing");
  assert.equal(judged(calls, sends), "nothing");
  assert.equal(judged(fresh, sends), "nothing");
});

test("a hidden copy that starts with Windows, deletes the first file and connects is dangerous", () => {
  const judged = (...events) => { const pc = new FakePc("tool.exe"); for (const [kind, title, detail = "", severity = 1] of events) pc.log(kind, title, detail, severity); return judge(pc); };
  const copy = "C:\\Users\\demo\\AppData\\Roaming\\Tool\\tool.exe", hides = ["evasion", "Hid a file", copy], starts = ["startup", "Set itself to start with Windows", `HKCU\\Run\\Tool = "${copy}"`, 2], leaves = ["evasion", "Tried to delete itself to hide its traces"], connects = ["network", "Tried to connect", "server.example:6666"];
  assert.equal(judged(hides, starts, leaves, connects), "danger");
  assert.notEqual(judged(starts, leaves, connects), "danger");
  assert.notEqual(judged(["evasion", "Hid a file", "C:\\Users\\demo\\AppData\\Roaming\\Tool\\settings.ini"], starts, leaves, connects), "danger");
  assert.notEqual(judged(hides, starts, connects), "danger");
});

test("reading the list of browser profiles is ordinary until the key inside is unlocked or something is sent", () => {
  const base = "C:\\Users\\demo\\AppData\\Local", chrome = `${base}\\Google\\Chrome\\User Data\\Local State`, edge = `${base}\\Microsoft\\Edge\\User Data\\Local State`;
  const judged = (paths, ...events) => { const pc = new FakePc("picker.exe"); for (const path of paths) assert.ok(pc.read(path)); for (const [kind, title, severity] of events) pc.log(kind, title, "", severity); return judge(pc); };
  assert.equal(judged([chrome]), "nothing");
  assert.equal(judged([chrome], ["startup", "Set itself to start with Windows", 2]), "nothing");
  assert.equal(judged([chrome, edge]), "suspicious");
  assert.notEqual(judged([chrome], ["decoy", "Asked Windows to unlock saved browser passwords", 3]), "nothing");
  assert.notEqual(judged([chrome], ["network", "Tried to connect", 1]), "nothing");
  assert.notEqual(judged([chrome, `${base}\\Google\\Chrome\\User Data\\Default\\Login Data`]), "nothing");
});

test("a program can list what is stored inside it", async () => {
  for (const bits of [64, 32]) {
    const { output, verdict } = await run("contents", bits);
    assert.equal(output.replace(/\r/g, ""), `type PAYLOAD\n name SECOND\n  language 1033\n  size 6\n name 101\n  language 1033\n  size 10\nseen 2 missing 0 error 0\nnt 1 server 0 wow ${bits === 32 ? 1 : 0}\n`);
    assert.equal(verdict, "nothing");
  }
});

both(["queued", "queued code counts as injection only in another program"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "C:\\Data 7 C:\\Data 7\nown 0 ran 5 bad 1\ncopy 1 0 ran 7\nother 0\n");
  assert.deepEqual(result.events.filter((e) => e.title === "Queued code inside another program").map((e) => e.detail), ["C:\\Windows\\System32\\notepad.exe"]);
  assert.equal(result.verdict, "suspicious");
});

both(["parts", "tabs, lists and trees keep what a program puts into them"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "tabs 1 0 1 General 7 count 2 selected 0 1\nrows 0 0 12 KB 5 count 1\ntree 1 1 1 0\n");
  assert.equal(result.verdict, "nothing");
});

both(["utilities", "everyday helper functions answer like Windows"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), `cabinet 1 files 2 folders 1
file story.txt 45649 0daee97f
file noise.dat 3000 fd8608c4
copied 1 closed 1
relative ..\\three\\a.txt
root C:\\ 1 0
bare "C:\\a b\\c.exe"
local 0 C:\\a b\\c.txt 12
small 80004003
grid 77 dims 2 size 4 bounds 1 4 free 0
text 0 1234
number 0 42 bad 80020005
picture 20 10 locked 0 stride 80
record tea and 5 9
binding ncalrpc:[tea]
resource 0 0 2
bad pointer 1 good pointer 0
math 1024.0 0.479 1.000
unicode 1
stream ::$DATA 0 38
`);
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
});

both(["seldom", "trees, checksums and calculations with variants answer like Windows"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), `11101 found 0 0 dropped 0 1 left 1 3 5
check cbf43926
add 3 32768 mul 5 81917.5 neg 2 -32767 div 80020012 order 0
line teapot-1234 -1
last 12 prefix 1 0
`);
  assert.equal(result.ended, "finished");
});

both(["refuses", "functions we do not have fail in the right way and the run counts as incomplete"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "start\nanswers 1 1\n");
  assert.equal(result.ended, "incomplete");
});

test("both ways of packing cabinets are unpacked", () => {
  const text = Array.from({ length: 900 }, (_, i) => `Line ${i} of a harmless story about tea number ${(i * i) % 97}.\r\n`).join("");
  for (const name of ["mszip", "lzx"]) {
    const cabinet = readCabinet(new Uint8Array(readFileSync(new URL(`./fixtures/${name}.cab`, import.meta.url)))), all = Buffer.concat([...unfold(cabinet, cabinet.folders[0])]);
    const [story, noise] = cabinet.files.map((file) => all.subarray(file.offset, file.offset + file.size));
    assert.equal(story.toString("latin1"), text, name);
    assert.equal(noise.length, 3000, name);
  }
  assert.equal(readCabinet(new Uint8Array(100)), null);
});

both(["frames", "windows, versions of system files and the mainboard answer like Windows"], (result, bits) => {
  assert.equal(result.output.replace(/\r/g, ""), `kernel32.dll 10.0.26100 Microsoft Corporation
C:\\Windows\\missing-file.dll none 2
resource 1 1
hook 1 steps 2
tree 1 1 1 1 TeaTable
layers 1 22 512 51 5
dialog 42 steps 11
board 1 entries 9 none 0 1168
cores ${bits === 64 ? 48 : 44} 122
parents end 1
`);
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
});

test("a hardware tool that loads its driver and looks for updates is not called dangerous", () => {
  const judged = (...events) => { const pc = new FakePc("sensors.exe"); for (const [kind, title, severity] of events) pc.log(kind, title, "", severity); return judge(pc); };
  const driver = ["tamper", "Tried to load its own driver into Windows", 2], online = ["network", "Tried to connect", 1];
  assert.equal(judged(driver, online), "suspicious");
  assert.equal(judged(driver, online, ["tamper", "Tried to switch off a Windows security service", 3]), "danger");
});

both(["entrance", "function entrances, entry registers and nested faults look like Windows"], (result, bits) => {
  assert.equal(result.output.replace(/\r/g, ""), bits === 64 ? "entry 1 1 back 1\nwhole 1 0\nstart 48 borrowed 21\n" : "entry 1 1 back 1\nwhole 1 0\nstart 8b borrowed 21\ncaught 1 ticks 1\n");
  assert.equal(result.ended, "finished");
});

both(["replies", "versions, text decoding, folders and old packed files answer like Windows"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "told 6.2 real 10.0\nbase64 1 5 hello bad 0 13\nfolder 1 5 backup 1\nobjects 0 c0000022 c0000034\nscan 3 63 31 tea\npaths C:\\three.txt 1 C:\\ 7 C:\\a,b.dll\nunpacked 11 11 teapotteapo\n");
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
});

both(["rights", "a program that stops without administrator rights is run again with them"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "no rights, stopping\ninstalling 0\n");
  assert.ok(result.events.some((e) => e.title === "Ran again as administrator"));
  assert.equal(result.verdict, "nothing");
});

both(["resident", "the registry, Windows services and programs that start with Windows work like the real ones"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), `made 1 keys 2 values 2 longest 6
key Blue 4
key Red 3
value Colour type 1 size 6 green
value Count type 4 size 4\x20
small 234
missing value 2 full key 5 tree 0 again 2
list 0 234 more 1 first Appinfo
printer 0 122 1 start 2 Print Spooler, LocalSystem
printer stopped 1 again 0 1062
twice 0 1073
start 1 again 0 1056
service TeaService works, 1
service ends
deleted 1 open 0 1060
started with Windows
`);
  assert.ok(result.events.some((e) => e.title === "Restarted the fake PC"));
  assert.equal(result.ended, "finished");
  assert.notEqual(result.verdict, "danger");
});

both(["keys", "a console program gets one key press and then has to wait"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "mode 1 file 0 6\nscreen 1 wide 1\nwaiting keys 2\nkey 13 down\nkey 13 up\nnothing more 258\nstraight to the screen\n");
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
});

both(["images", "a program finds the parts of a program in memory, and swapping a shared Windows library is noticed"], (result, bits) => {
  assert.equal(result.output.replace(/\r/g, ""), `imports 1 size 1 exports 0\nsection .text 1\ncopied 6 tea\nkinds 1 0 0\n${bits === 32 ? "divided -1000000000 rest -7\n" : ""}`);
  assert.ok(result.events.some((e) => e.title === "Tried to swap a Windows library that every program uses"));
  assert.equal(result.verdict, "suspicious");
});

both(["elder", "an old program that refuses this Windows is run again on Windows 7"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "only for Windows 7\nbuild 7601 Service Pack 1 1, Windows 7 Professional, inside 0, plain 1db10106\n");
  assert.ok(result.events.some((e) => e.title === "Ran again on an older Windows"));
  assert.equal(result.verdict, "nothing");
});

both(["native", "files opened, measured, renamed and cut with the inner functions of Windows behave like the real ones"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), `folder 0 2 as file c00000ba
missing c0000034 made 0 2
size 0 9 24 small c0000004 name 0 66 \\Users\\demo\\Documents\\tea\\cup.txt
moved 0 cut 0 now 5 gone 1
volume 0 NTFS 0 cluster 4096
no folder 3 no file 2
`);
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
});

both(["cycles", "work that is short on a real processor also looks short when a program counts processor cycles"], (result) => {
  assert.equal(result.output.trim(), "work quick, waited yes, a second is 1, sum 1");
  assert.equal(result.ended, "finished");
});

both(["mutexes", "a named lock is gone when the last program that held it has closed it or ended"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "first 0 twice 183 open 1 closed 0 2 new 0\nsecond program 0\n");
  assert.equal(result.ended, "finished");
  assert.equal(result.verdict, "nothing");
});

test("a program that borrows the name of a Windows system file or library ending is suspicious", () => {
  const judged = (...events) => { const pc = new FakePc("setup.exe"); for (const [kind, title, detail] of events) pc.log(kind, title, detail); return judge(pc); };
  const made = (path) => ["write", "Created a program or script", path], started = (line) => ["process", "Started another program", line];
  const temp = "C:\\Users\\demo\\AppData\\Local\\Temp";
  assert.equal(judged(made(`${temp}\\svchost.exe`), started(`"${temp}\\svchost.exe" -k`)), "suspicious");
  assert.equal(judged(["write", "Wrote a file", `${temp}\\notes.txt`], started(`rundll32.exe "${temp}\\notes.txt",Start`)), "suspicious");
  assert.equal(judged(made(`${temp}\\svchost.exe`)), "nothing");
  assert.equal(judged(started("C:\\Windows\\System32\\svchost.exe -k netsvcs")), "nothing");
  assert.equal(judged(made(`${temp}\\helper.exe`), started(`${temp}\\helper.exe /quiet`)), "nothing");
  assert.equal(judged(made(`${temp}\\MSI1A2B.tmp`), started(`rundll32.exe "${temp}\\MSI1A2B.tmp",zzzzInvokeManagedCustomActionOutOfProc SfxCA_1 2`)), "nothing");
  assert.equal(judged(["write", "Wrote a file", `${temp}\\printer.inf`], started(`rundll32.exe setupapi.dll,InstallHinfSection DefaultInstall 132 ${temp}\\printer.inf`)), "nothing");
});

both(["nodevice", "drawing without a device fails with the right error, also many times"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), "6 6 6 6\n");
  assert.equal(result.verdict, "nothing");
});

both(["inifile", "settings files list their sections and keys and keep one value per key"], (result) => {
  assert.equal(result.output.replace(/\r/g, ""), 'sections <General> <Window>\nkeys <Color> <Size>\nlines <Color=blue> <Size=" 12 ">\ncut <Genera>\n15 6 blue 640\nnone 1 [ 12 ]\n');
  assert.equal(result.verdict, "nothing");
});

test("numbered functions of the two network libraries get their own names", () => {
  assert.deepEqual(["ws2_32.dll", "wsock32.dll"].map((dll) => [10, 11, 12].map((number) => ordinalName(dll, number))), [["ioctlsocket", "inet_addr", "inet_ntoa"], ["inet_addr", "inet_ntoa", "ioctlsocket"]]);
});

test("names of C++ functions tell how many values they take", () => {
  assert.equal(argumentsOf("?setw@std@@YA?AU?$_Smanip@_J@1@_J@Z", false), 0);
  assert.equal(argumentsOf("?sputn@?$basic_streambuf@DU?$char_traits@D@std@@@std@@QAE_JPBD_J@Z", false), 3);
  assert.equal(argumentsOf("?seekg@?$basic_istream@DU?$char_traits@D@std@@@std@@QAEAAV12@V?$fpos@U_Mbstatet@@@2@@Z", false), 6);
  assert.equal(argumentsOf("not a C++ name", false), undefined);
});

both(["shares", "code shared into another program through a memory section runs there"], (result) => {
  assert.equal(result.output.trim(), "mapped 0 1\nhello from the shared copy");
  for (const title of ["Emptied another program to replace its code", "Wrote code into another program", "Started code inside another program"]) assert.ok(titles(result).includes(title), title);
});

test("IP lookup services get a normal answer, lookalikes do not", () => {
  const pc = new FakePc("x.exe"), read = (url) => new TextDecoder().decode(contentFor(pc, url));
  assert.equal(JSON.parse(read("http://ip-api.com/json/")).query, "203.0.113.7");
  assert.equal(JSON.parse(read("https://api.ipify.org?format=json")).ip, "203.0.113.7");
  assert.equal(read("https://api.ipify.org/"), "203.0.113.7");
  assert.equal(read("https://ip-api.com.example.invalid/json"), REPLY);
  assert.equal(read("https://example.invalid/?u=ip-api.com"), REPLY);
});

test("a script engine that tries to call a server's answer is reported, printing it is not", () => {
  const printed = new FakePc("x.exe"), called = new FakePc("x.exe");
  printed.print(`the server said ${REPLY}\n`);
  assert.equal(printed.events.length, 0);
  called.print("tool.exe: [string \"return\"]:1: attempt to call global '");
  called.print("__isthisarat_reply' (a nil value)\n");
  assert.deepEqual(called.events.map((e) => e.kind), ["remote-code"]);
});

test("listing every folder with decoys changes nothing", () => {
  const pc = new FakePc("x.exe");
  for (const decoy of DECOYS) for (const path of decoy.paths) assert.ok(pc.list(path.replace(/[^\\]+$/, "*")).length, path);
  assert.equal(judge(pc), "nothing");
  assert.equal(pc.touched.size, 0);
});

test("every decoy is recognized when it is sent", () => {
  for (const decoy of DECOYS) {
    const pc = new FakePc("x.exe"), file = pc.lookup(decoy.paths[0]);
    pc.send("POST https://example.invalid/", file.data);
    assert.equal(judge(pc), "danger", decoy.id);
    assert.ok(pc.leaks.some((l) => l.label === decoy.label), decoy.id);
  }
});

test("replies may be bytes, and real archives are unpacked", () => {
  const archive = zip([["tool/readme.txt", "hello ".repeat(2000)]]), pc = new FakePc("x.exe");
  assert.equal(new TextDecoder().decode(readZip(archive)[0][1]), "hello ".repeat(2000));
  pc.replies = new Map([["https://example.invalid/a.zip", archive]]);
  perform(pc, "curl -o a.zip https://example.invalid/a.zip");
  perform(pc, "tar -xf a.zip");
  assert.equal(pc.lookup("C:\\Users\\demo\\Downloads\\tool\\readme.txt")?.data.length, 12000);
});

test("damaged programs never throw", async () => {
  const good = fixture("thief64");
  for (const cut of [600, 1500, 3000]) assert.ok(await runInFakePc("cut.exe", good.slice(0, cut), { milliseconds: 1500 }));
  for (let seed = 1; seed < 6; seed++) {
    const bad = good.slice();
    for (let i = 0; i < 40; i++) bad[(i * 7919 * seed) % bad.length] ^= seed * 37;
    bad[0] = 0x4d; bad[1] = 0x5a;
    assert.ok(await runInFakePc("bad.exe", bad, { milliseconds: 1500 }));
  }
});
