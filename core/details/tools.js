import { toLatin1 } from "../bytes.js";

const VISUAL_STUDIO = [[1450, "2026"], [1430, "2022"], [1420, "2019"], [1410, "2017"], [1400, "2015"], [1200, "2013"], [1100, "2012"], [1000, "2010"], [900, "2008"], [800, "2005"], [710, "2003"], [700, "2002"], [600, "6.0"]];

const SECTION_RULES = [
  [/^UPX[0-9!]/, "packer", "UPX"], [/^\.?vmp\d/i, "protector", "VMProtect"], [/^\.(?:themida|winlice)/i, "protector", "Themida or WinLicense"],
  [/^\.aspack|^\.adata/, "packer", "ASPack"], [/^\.MPRESS/, "packer", "MPRESS"], [/^\.?petite/, "packer", "Petite"], [/^\.enigma/, "protector", "Enigma"],
  [/^\.nsp\d/, "packer", "NsPack"], [/^PEC2|^PECompact/, "packer", "PECompact"], [/^\.svkp/i, "protector", "SVK Protector"], [/^\.ndata/, "installer", "NSIS"],
  [/^\.wixburn/, "installer", "WiX Burn"], [/^\.?FSG!/, "packer", "FSG"], [/^\.yP$|^yC$/, "protector", "Yoda's Protector"], [/^\.obsidiu/i, "protector", "Obsidium"],
  [/^\.arch$|^\.srdata$/, "protector", "Arxan"], [/^\.bind$/, "protector", "SteamStub"], [/^\.grfn\d/, "protector", "Griffin"], [/^\.reacto/i, "protector", ".NET Reactor"],
];

const TEXT_RULES = [
  [/Nullsoft Install System v?([\d.a-z-]+)?/, "installer", "NSIS"], [/Inno Setup Setup Data \(([\d.]+)/, "installer", "Inno Setup"], [/JR\.Inno\.Setup/, "installer", "Inno Setup"],
  [/InstallShield/, "installer", "InstallShield"], [/WixBundle|\.wixburn/, "installer", "WiX Burn"], [/Advanced Installer/, "installer", "Advanced Installer"],
  [/7zS\.sfx|7-Zip SFX|7zSfxMod/, "installer", "7-Zip self-extractor"], [/WinRAR SFX|sfxrar/i, "installer", "WinRAR self-extractor"], [/WEXTRACT\.EXE|wextract\.pdb/i, "installer", "Microsoft self-extracting CAB"],
  [/squirrel(?:aware|\.windows)|SquirrelSetup/i, "installer", "Squirrel"],
  [/\bpyi-windows-manifest-filename|PyInstaller|_MEIPASS2?\b|_PYI_APPLICATION_HOME_DIR/, "packager", "PyInstaller"], [/NUITKA_ONEFILE_PARENT|nuitka_/i, "packager", "Nuitka"],
  [/Electron\/([\d.]+)|electron\.asar/, "framework", "Electron"], [/node_modules[\\/]pkg|PKG_EXECPATH|pkg\/prelude/, "packager", "Node.js pkg"], [/NODE_SEA_(?:BLOB|FUSE)/, "packager", "Node.js single executable"],
  [/AU3!EA06|AutoIt v3|AutoIt3 Script/i, "language", "AutoIt"], [/>AUTOHOTKEY SCRIPT<|AutoHotkeyGUI/, "language", "AutoHotkey"],
  [/Go build(?:inf:| ID: ")/, "compiler", "Go"], [/\bgo(1\.\d{1,2}(?:\.\d+)?)\b(?=[^]{0,400}\bpath\t)/, "compiler", "Go"], [/rustc[\\/ ](?:version )?(\d+\.\d+\.\d+)?|\/rustc\/[0-9a-f]{40}/, "compiler", "Rust"],
  [/GCC: \([^)]{0,80}\) (\d+\.\d+(?:\.\d+)?)/, "compiler", "GCC (MinGW)"], [/clang version (\d+\.\d+(?:\.\d+)?)/, "compiler", "Clang"], [/Embarcadero (?:Delphi|RAD)|Borland\\Delphi|SOFTWARE\\Embarcadero/i, "compiler", "Delphi"],
  [/Free Pascal|FPC (\d+\.\d+\.\d+)/, "compiler", "Free Pascal"], [/Zig (\d+\.\d+)|zig-cache/, "compiler", "Zig"], [/@nimrod|NimMain|\bnim_program_result/, "compiler", "Nim"],
  [/ConfusedByAttribute|ConfuserEx v?([\d.]+)?/, "protector", "ConfuserEx"], [/SmartAssembly/, "protector", "SmartAssembly"], [/DotfuscatorAttribute/, "protector", "Dotfuscator"], [/ObfuscatedByGoliath|Babel\.Obfuscator/i, "protector", "Babel or Goliath"],
  [/costura\./i, "packager", "Costura (bundled .NET libraries)"], [/DOTNET_BUNDLE_EXTRACT_BASE_DIR/, "packager", ".NET single file"],
  [/UnityPlayer\.dll|UnityMain/, "framework", "Unity"], [/Qt(\d)Core(?:d)?\.dll/, "framework", "Qt"], [/tauri[:-]|tauri\.localhost/, "framework", "Tauri"], [/flutter_windows\.dll/, "framework", "Flutter"],
];

const HEAD = 24 * 1024 * 1024;
const TAIL = 2 * 1024 * 1024;

function linkerOf({ majorLinkerVersion: major, minorLinkerVersion: minor }, managed, rich) {
  const version = `${major}.${String(minor).padStart(2, "0")}`;
  const evidence = `linker version ${version}`;
  if (major === 48 || major === 80 || major === 11 && managed) return { kind: "linker", name: "Roslyn or csc", version, evidence };
  if (major === 2 && minor === 25) return { kind: "linker", name: "Delphi or C++Builder linker", version, evidence };
  if (major === 2 && minor >= 20) return { kind: "linker", name: "GNU ld", version, evidence };
  if (major === 14 && minor === 0 && !rich && !managed) return { kind: "linker", name: "LLVM linker (likely)", version: null, evidence: `${evidence}, no Rich header` };
  if (major >= 5 && major <= 14) return { kind: "linker", name: "Microsoft Linker", version, evidence };
  return { kind: "linker", name: "Unknown linker", version, evidence };
}

export function findTools(pe, bytes, { sectionNames, rich, managed }) {
  const found = [];
  const add = (kind, name, version, evidence) => {
    const same = found.find((tool) => tool.kind === kind && tool.name === name);
    if (same) same.version ??= version ?? null;
    else found.push({ kind, name, version: version ?? null, evidence });
  };
  const linker = linkerOf(pe.header, managed, rich);
  found.push(linker);
  if (rich && linker.name === "Microsoft Linker") {
    const number = pe.header.majorLinkerVersion * 100 + pe.header.minorLinkerVersion;
    const release = VISUAL_STUDIO.find(([from]) => number >= from);
    if (release) add("compiler", "Microsoft Visual C++", null, `Rich header, Visual Studio ${release[1]} tools`);
  }
  for (const name of sectionNames) for (const [pattern, kind, tool] of SECTION_RULES) if (pattern.test(name)) add(kind, tool, null, `section ${name}`);
  const pieces = bytes.length <= HEAD + TAIL ? [bytes] : [bytes.subarray(0, HEAD), bytes.subarray(bytes.length - TAIL)];
  for (const piece of pieces) {
    const text = toLatin1(piece);
    for (const [pattern, kind, tool] of TEXT_RULES) {
      const match = pattern.exec(text);
      if (match) add(kind, tool, match[1], `text "${match[0].replace(/[^\x20-\x7e]/g, " ").slice(0, 60)}"`);
    }
  }
  if (managed) add("runtime", ".NET", managed === true ? null : managed, "CLR header");
  return found;
}
