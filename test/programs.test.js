import assert from "node:assert/strict";
import { test } from "node:test";
import { runInFakePc } from "../sandbox/run.js";
import { interfaceName } from "../sandbox/interfaces.js";
import { buildProgram } from "./program-kit.js";

const KERNEL = ["LoadLibraryA", "GetProcAddress", "CreateDirectoryA", "ExitProcess"];
const titles = (result) => result.events.map((e) => e.title);
const asksFor = (library, name) => buildProgram({
  imports: { "kernel32.dll": KERNEL }, texts: { library, name, folder: "C:\\Users\\demo\\Documents\\made" },
  code: ({ call, stopIfZero }) => {
    call("LoadLibraryA", "library");
    call("GetProcAddress", "eax", "name");
    stopIfZero();
    call("CreateDirectoryA", "folder", 0);
    call("ExitProcess", 0);
  },
});

test("a packed program finds the variables of the C library, not only its functions", async () => {
  for (const name of ["_adjust_fdiv", "_acmdln", "_wcmdln", "__initenv", "_commode", "malloc", "_ftol", "_mbsnbcat", "_crt_debugger_hook"]) assert.ok(titles(await runInFakePc("packed.exe", asksFor("msvcrt.dll", name))).includes("Created a folder"), name);
  assert.ok(!titles(await runInFakePc("packed.exe", asksFor("msvcrt.dll", "no_such_name_here"))).includes("Created a folder"));
  assert.ok(!titles(await runInFakePc("packed.exe", asksFor("user32.dll", "_acmdln"))).includes("Created a folder"));
});

const madeFolder = async (program) => titles(await runInFakePc("a.exe", program)).includes("Created a folder");

test("Windows has no cursor with a made-up number, and programs use that to notice a fake PC", async () => {
  const asksCursor = (number) => buildProgram({
    imports: { "kernel32.dll": KERNEL, "user32.dll": ["LoadCursorA"] }, texts: { folder: "C:\\Users\\demo\\Documents\\made" },
    code: ({ call, stopIfZero }) => { call("LoadCursorA", 0, number); stopIfZero(); call("CreateDirectoryA", "folder", 0); call("ExitProcess", 0); },
  });
  assert.equal(await madeFolder(asksCursor(32512)), true);
  assert.equal(await madeFolder(asksCursor(0x1234)), false);
});

test("the registry of the fake PC knows the names of the interfaces of Windows", async () => {
  const key = "Interface\\{00020400-0000-0000-C000-000000000046}";
  const result = await runInFakePc("a.exe", buildProgram({
    imports: { "kernel32.dll": KERNEL, "advapi32.dll": ["RegQueryValueA"] }, texts: { key, size: "@\0\0\0", found: " ".repeat(80) },
    code: ({ call }) => { call("RegQueryValueA", 0x80000000, "key", "found", "size"); call("CreateDirectoryA", "found", 0); call("ExitProcess", 0); },
  }));
  assert.match(result.events.find((e) => e.title === "Created a folder").detail, /IDispatch/);
  assert.equal(interfaceName("HKCR\\Interface\\{00000000-1111-2222-3333-444444444444}"), undefined);
});

test("helpers of old compilers that work on processor registers do their work", async () => {
  const folder = "C:\\Users\\demo\\Documents\\made";
  const rounds = (load) => buildProgram({
    imports: { "kernel32.dll": KERNEL, "msvcrt.dll": ["_ftol"] }, texts: { folder },
    code: ({ call, raw, stopIfZero }) => { raw(0xd9, load); call("_ftol"); stopIfZero(); call("CreateDirectoryA", "folder", 0); call("ExitProcess", 0); },
  });
  assert.equal(await madeFolder(rounds(0xe8)), true);
  assert.equal(await madeFolder(rounds(0xee)), false);
  const guarded = buildProgram({
    imports: { "kernel32.dll": KERNEL, "msvcrt.dll": ["_EH_prolog"] }, texts: { folder },
    code: ({ call, raw }) => { raw(0xb8, 0, 0, 0, 0); call("_EH_prolog"); raw(0x8b, 0x4d, 0xf4, 0x64, 0x89, 0x0d, 0, 0, 0, 0, 0xc9); call("CreateDirectoryA", "folder", 0); call("ExitProcess", 0); },
  });
  const result = await runInFakePc("a.exe", guarded);
  assert.ok(titles(result).includes("Created a folder"));
  assert.equal(result.ended, "finished");
});

test("memory that is already reserved cannot be reserved again, so a loader picks another place", async () => {
  const twice = (kind) => buildProgram({
    imports: { "kernel32.dll": [...KERNEL, "VirtualAlloc"] }, texts: { folder: "C:\\Users\\demo\\Documents\\made" },
    code: ({ call, stopIfZero }) => { call("VirtualAlloc", 0x1e000000, 0x40000, 0x2000, 4); call("VirtualAlloc", 0x1e020000, 0x1000, kind, 4); stopIfZero(); call("CreateDirectoryA", "folder", 0); call("ExitProcess", 0); },
  });
  assert.equal(await madeFolder(twice(0x3000)), false);
  assert.equal(await madeFolder(twice(0x1000)), true);
});

test("calls with made-up values fail like in Windows, because packers check that", async () => {
  const succeeds = (dll, name, ...args) => madeFolder(buildProgram({
    imports: { "kernel32.dll": [...KERNEL, ...(dll === "kernel32.dll" ? [name] : [])], ...(dll === "kernel32.dll" ? {} : { [dll]: [name] }) }, texts: { folder: "C:\\Users\\demo\\Documents\\made" },
    code: ({ call, stopIfZero }) => { call(name, ...args); stopIfZero(); call("CreateDirectoryA", "folder", 0); call("ExitProcess", 0); },
  }));
  assert.equal(await succeeds("kernel32.dll", "IsValidCodePage", 1252), true);
  assert.equal(await succeeds("kernel32.dll", "IsValidCodePage", 345678), false);
  assert.equal(await succeeds("kernel32.dll", "SetThreadPriority", 0, 1), false);
  assert.equal(await succeeds("user32.dll", "UpdateWindow", 0), false);
  assert.equal(await succeeds("advapi32.dll", "CloseServiceHandle", 0), false);
  assert.equal(await succeeds("user32.dll", "InvalidateRect", 0, 0, 0), true);
  assert.equal(await succeeds("kernel32.dll", "GetLocaleInfoA", 0x409, 2, 0, 0), true);
  assert.equal(await succeeds("kernel32.dll", "GetLocaleInfoA", 0x7654, 2, 0, 0), false);
  assert.equal(await succeeds("gdi32.dll", "GetStockObject", 0), true);
  assert.equal(await succeeds("gdi32.dll", "GetStockObject", 7654), false);
  assert.equal(await succeeds("user32.dll", "GetDC", 0), true);
  assert.equal(await succeeds("user32.dll", "GetDC", 0x7654320), false);
  assert.equal(await succeeds("user32.dll", "LoadIconA", 0x400000, 1), true);
});

test("questions about letters get the same answers from ready machine code", async () => {
  const asks = (name, letter) => madeFolder(buildProgram({
    imports: { "kernel32.dll": KERNEL, "msvcrt.dll": [name] }, texts: { folder: "C:\\Users\\demo\\Documents\\made" },
    code: ({ call, raw, stopIfZero }) => { call(name, letter.charCodeAt(0)); raw(0x83, 0xc4, 4, 0x85, 0xc0); stopIfZero(); call("CreateDirectoryA", "folder", 0); call("ExitProcess", 0); },
  }));
  for (const [name, yes, no] of [["isalpha", "q", "7"], ["isdigit", "7", "q"], ["isupper", "Q", "q"], ["islower", "q", "Q"], ["isspace", " ", "q"], ["isalnum", "7", "-"], ["isxdigit", "f", "g"], ["ispunct", "-", "q"], ["isalpha", "z", "\u00e9"]]) {
    assert.equal(await asks(name, yes), true, name);
    assert.equal(await asks(name, no), false, name);
  }
});

test("names that a program only saw in a folder list are not taken for its own text", async () => {
  const folder = "C:\\Users\\demo\\Documents\\*.docx", own = "a sentence of the program";
  const program = buildProgram({
    imports: { "kernel32.dll": [...KERNEL, "VirtualAlloc", "FindFirstFileA", "lstrcpyA"] }, texts: { folder, own },
    code: ({ call }) => {
      call("VirtualAlloc", 0, 4096, 0x3000, 4);
      call("FindFirstFileA", "folder", "eax");
      call("VirtualAlloc", 0, 4096, 0x3000, 4);
      call("lstrcpyA", "eax", "own");
      call("ExitProcess", 0);
    },
  });
  const result = await runInFakePc("a.exe", program);
  assert.ok(titles(result).includes("Listed a folder"));
  assert.match(result.memory, /a sentence of the program/);
  assert.doesNotMatch(result.memory, /homework\.docx/);
});

test("a program that hides a renamed copy of itself in the Windows folder is suspicious, a tool that installs itself is not", async () => {
  const copiesItself = async (name, target) => {
    const room = 0x10000000, build = (size) => buildProgram({
      imports: { "kernel32.dll": ["VirtualAlloc", "CreateFileA", "ReadFile", "WriteFile", "ExitProcess"] },
      texts: { target, own: `C:\\Users\\demo\\Downloads\\${name}`, count: "\x01\0\0\0" },
      code: ({ call }) => {
        call("VirtualAlloc", room, 0x4000, 0x3000, 4);
        call("CreateFileA", "own", 0x80000000, 1, 0, 3, 0, 0);
        call("ReadFile", "eax", room, size, "count", 0);
        call("CreateFileA", "target", 0x40000000, 0, 0, 2, 0, 0);
        call("WriteFile", "eax", room, size, "count", 0);
        call("ExitProcess", 0);
      },
    });
    return runInFakePc(name, build(build(1).length));
  };
  const hidden = await copiesItself("holiday.exe", "C:\\Windows\\System32\\Explore.exe");
  assert.equal(hidden.verdict, "suspicious");
  assert.ok(titles(hidden).includes("Put a copy of itself under another name into the Windows folder"));
  for (const [name, target] of [["monitor64.exe", "C:\\Windows\\monitor64.exe"], ["monitor64 (1).exe", "C:\\Windows\\monitor64.exe"], ["setup.exe", "C:\\Program Files\\Editor\\editor.exe"]]) assert.equal((await copiesItself(name, target)).verdict, "nothing", target);
});
