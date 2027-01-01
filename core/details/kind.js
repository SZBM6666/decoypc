import { toLatin1 } from "../bytes.js";
import { isAndroid } from "../formats/android.js";
import { openPackage } from "../formats/android-package.js";

const SIGNATURES = [
  ["7z\xbc\xaf\x27\x1c", "7z archive", "7-zip archive data", "archive"], ["Rar!\x1a\x07\x01\x00", "RAR archive", "RAR archive data, v5", "archive"], ["Rar!\x1a\x07\x00", "RAR archive", "RAR archive data", "archive"],
  ["\x1f\x8b\x08", "GZIP archive", "gzip compressed data", "gzip"], ["MSCF\0\0\0\0", "CAB archive", "Microsoft Cabinet archive data", "archive"], ["\xfd7zXZ\0", "XZ archive", "XZ compressed data", "archive"],
  ["BZh", "BZIP2 archive", "bzip2 compressed data", "archive"], ["\x28\xb5\x2f\xfd", "Zstandard archive", "Zstandard compressed data", "archive"], ["MSWIM\0\0\0", "WIM archive", "Windows imaging (WIM) image", "archive"],
  ["\x4c\0\0\0\x01\x14\x02\0", "Windows shortcut", "MS Windows shortcut", "lnk"], ["\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "Compound file", "Composite Document File V2 Document", "ole"], ["{\\rtf", "RTF document", "Rich Text Format data", "text"],
  ["\x7fELF", "Linux program", "ELF", "elf"], ["\xce\xfa\xed\xfe", "macOS program", "Mach-O", "macho"], ["\xcf\xfa\xed\xfe", "macOS program", "Mach-O", "macho"], ["\xfe\xed\xfa\xce", "macOS program", "Mach-O", "macho"], ["\xfe\xed\xfa\xcf", "macOS program", "Mach-O", "macho"],
  ["Cr24", "Browser extension", "Google Chrome extension", "zip"], ["dex\n0", "Android code", "Dalvik dex file", "data"], ["ITSF", "Windows help file", "MS Windows HtmlHelp Data", "data"], ["\x1bLua", "Lua bytecode", "Lua bytecode", "data"],
  ["\x89PNG\r\n\x1a\n", "PNG image", "PNG image data", "data"], ["GIF8", "GIF image", "GIF image data", "data"], ["\xff\xd8\xff", "JPEG image", "JPEG image data", "data"], ["RIFF", "RIFF media", "RIFF (little-endian) data", "data"], ["ID3", "MP3 audio", "Audio file with ID3", "data"],
  ["OggS", "Ogg media", "Ogg data", "data"], ["SQLite format 3\0", "SQLite database", "SQLite 3.x database", "data"], ["\0asm", "WebAssembly", "WebAssembly (wasm) binary module", "data"], ["!<arch>\n", "Library archive", "current ar archive", "data"], ["\xe4\x52\x5c\x7b\x8c\xd8\xa7\x4d", "OneNote notebook", "Microsoft OneNote", "data"],
];
const OFFICE = [["word/", "Word document", "Microsoft Word 2007+"], ["xl/", "Excel workbook", "Microsoft Excel 2007+"], ["ppt/", "PowerPoint presentation", "Microsoft PowerPoint 2007+"]];

export function identify(bytes) {
  const head = Array.from(bytes.subarray(0, 1024), (byte) => String.fromCharCode(byte)).join("");
  const result = (type, magic, format, extra = {}) => ({ type, magic, format, ...extra });
  if (!bytes.length) return result("Empty file", "empty", "data");
  if (head.startsWith("MZ")) {
    const at = bytes.length >= 64 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(60, true) : 0;
    const signature = toLatin1(bytes.subarray(at, at + 4));
    if (at && signature === "PE\0\0") return result("Windows program", "PE", "pe");
    return result(at && signature.startsWith("NE") ? "Old Windows program" : "DOS program", at && signature.startsWith("NE") ? "MS-DOS executable, NE" : "MS-DOS executable", "data");
  }
  if (/%PDF-/.test(head)) return result("PDF document", `PDF document, version ${head.match(/%PDF-(\d\.\d)/)?.[1] ?? "unknown"}`, "pdf");
  if (head.startsWith("\xca\xfe\xba\xbe")) return bytes[7] >= 45 ? result("Java class", `compiled Java class data, version ${bytes[7]}.0`, "data") : result("macOS program", "Mach-O", "macho");
  if (/^PK(?:\x03\x04|\x05\x06|\x07\x08)/.test(head)) {
    let archive = null;
    try { archive = openPackage(bytes); } catch {}
    if (!archive) return result("ZIP archive", "Zip archive data", "zip", { archive });
    if (archive.has("AndroidManifest.xml") || isAndroid(bytes)) return result("Android app", "Android package (APK)", "apk", { archive });
    if (archive.has("[Content_Types].xml")) for (const [folder, type, magic] of OFFICE) if (archive.names().some((name) => name.startsWith(folder))) return result(type, magic, "office", { archive });
    if (archive.has("mimetype") && archive.has("content.xml")) return result("OpenDocument file", "OpenDocument", "zip", { archive });
    if (archive.has("META-INF/MANIFEST.MF") || archive.names().some((name) => name.endsWith(".class"))) return result("Java program", "Java archive data (JAR)", "jar", { archive });
    return result("ZIP archive", "Zip archive data", "zip", { archive });
  }
  for (const [start, type, magic, format] of SIGNATURES) if (head.startsWith(start)) return result(type, magic, format);
  if (head.slice(257, 262) === "ustar") return result("TAR archive", "POSIX tar archive", "tar");
  if (bytes.length > 34816 && toLatin1(bytes.subarray(32769, 32774)) === "CD001") return result("Disk image", "ISO 9660 CD-ROM filesystem data", "data");
  return textKind(bytes, result);
}

function textKind(bytes, result) {
  const sample = bytes.subarray(0, 65536);
  if (bytes[0] === 0xff && bytes[1] === 0xfe || bytes[0] === 0xfe && bytes[1] === 0xff) return result("Text", `Unicode text, UTF-16, ${bytes[0] === 0xff ? "little" : "big"}-endian text`, "text");
  if (sample.some((byte) => byte < 7 || byte > 13 && byte < 27 || byte === 127)) return result("Unknown file type", "data", "data");
  let coding = "ASCII text";
  if (sample.some((byte) => byte > 127)) {
    try { new TextDecoder("utf-8", { fatal: true }).decode(sample, { stream: true }); coding = "Unicode text, UTF-8 text"; } catch { coding = "ISO-8859 text"; }
  }
  const text = toLatin1(sample).trimStart();
  const script = text.match(/^#!\s*(\S+)(?:\s+(\S+))?/);
  if (script) return result("Script", `${(script[1].endsWith("env") ? script[2] : script[1].split("/").pop()) ?? "unknown"} script, ${coding} executable`, "text");
  if (/^<!doctype html|^<html/i.test(text)) return result("Web page", `HTML document, ${coding}`, "text");
  if (/^<\?xml/i.test(text)) return result("XML text", `XML document, ${coding}`, "text");
  return result("Text", `${coding}${text.includes("\r\n") ? ", with CRLF line terminators" : ""}`, "text");
}
