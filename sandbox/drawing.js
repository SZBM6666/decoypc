import "./desktop.js";
import { APIS, add, handleOf, latin, returns, signed, steady } from "./api.js";
import { plain } from "./extras.js";
import { DRAWN } from "./tables.js";

const P = "gdiplus.dll", U = "user32.dll", G = "gdi32.dll", X = "uxtheme.dll", I = "imm32.dll", C = "comctl32.dll";
const INVALID_PARAMETER = 2, OUT_OF_MEMORY = 3, FILE_NOT_FOUND = 10, NO_PROPERTY = 19, ARGB = 0x26200a, LARGEST = 0x4000000;
const floats = (values) => new Uint8Array(Float32Array.from(values).buffer);
const single = (bits) => new Float32Array(Uint32Array.of(bits).buffer)[0];
const depthOf = (format) => (format >>> 8) & 255 || 32;
const strideOf = (width, format) => Math.ceil((width * depthOf(format)) / 32) * 4;

for (const [shape, names] of Object.entries(DRAWN)) {
  const [count, code = ""] = shape.split(":"), outputs = [...code.matchAll(/([hn])(\w)/g)].map(([, kind, at]) => [kind, parseInt(at, 16)]);
  for (const name of names.split(" ")) {
    if (APIS[`Gdip${name}`]) continue;
    add(P, `Gdip${name}`, Number(count), outputs.length ? (c) => {
      for (const [kind, i] of outputs) if (!c.n(i)) return INVALID_PARAMETER; else if (kind === "h") c.m.putPtr(c.n(i), c.m.open({ kind: "drawing" })); else c.m.put32(c.n(i), 0);
      return 0;
    } : steady(0));
  }
}
const forget = (c) => { if (/^(?:drawing|image|graphics)$/.test(handleOf(c)?.kind)) c.m.handles.delete(c.n(0)); return 0; };
add(P, Object.keys(APIS).filter((name) => /^Gdip(?:Delete|Dispose)/.test(name) && APIS[name][0] === 1).join(" "), 1, forget);

export const pictureSize = (data) => {
  const view = new DataView(data.buffer, data.byteOffset, data.length), head = latin(data.subarray(0, 4));
  if (data.length > 24 && head === "\x89PNG") return [view.getUint32(16), view.getUint32(20)];
  if (data.length > 10 && head === "GIF8") return [view.getUint16(6, true), view.getUint16(8, true)];
  if (data.length > 26 && head.startsWith("BM")) return [view.getInt32(18, true), Math.abs(view.getInt32(22, true))];
  if (data.length > 8 && head === "\0\0\x01\0") return [data[6] || 256, data[7] || 256];
  if (!head.startsWith("\xff\xd8")) return null;
  for (let at = 2; at + 9 < data.length && data[at] === 0xff; at += 2 + view.getUint16(at + 2)) if (data[at + 1] >= 0xc0 && data[at + 1] <= 0xc3) return [view.getUint16(at + 7), view.getUint16(at + 5)];
  return [16, 16];
};
const image = (c, at, more) => { c.m.putPtr(at, c.m.open({ kind: "image", format: ARGB, width: 16, height: 16, ...more })); return 0; };
const known = (c) => { const object = handleOf(c); return object?.kind === "image" ? object : null; };
const decode = (c, data, at) => { const size = data && pictureSize(data); return size ? image(c, at, { width: size[0], height: size[1] }) : OUT_OF_MEMORY; };
const fromFile = (c) => { const file = c.pc.lookup(c.s(0, true)); c.m.putPtr(c.n(1), 0); return file ? decode(c, file.data, c.n(1)) : FILE_NOT_FOUND; };
const fromStream = (c) => { const bytes = c.m.state.objects?.get(c.n(0))?.bytes; return bytes?.length ? decode(c, bytes, c.n(1)) : image(c, c.n(1)); };
add(P, "GdipCreateBitmapFromFile GdipCreateBitmapFromFileICM GdipLoadImageFromFile GdipLoadImageFromFileICM", 2, fromFile);
add(P, "GdipCreateBitmapFromStream GdipCreateBitmapFromStreamICM GdipLoadImageFromStream GdipLoadImageFromStreamICM", 2, fromStream);
add(P, "GdipCreateBitmapFromScan0", 6, (c) => image(c, c.n(5), { width: signed(c.d(0)), height: signed(c.d(1)), format: c.d(3), stride: c.n(4) ? signed(c.d(2)) : 0, pixels: c.n(4) }));
add(P, "GdipCreateBitmapFromGraphics", 4, (c) => image(c, c.n(3), { width: signed(c.d(0)), height: signed(c.d(1)) }));
add(P, "GdipCreateBitmapFromHICON", 2, (c) => image(c, c.n(1), { width: 32, height: 32 }));
add(P, "GdipCreateBitmapFromResource", 3, (c) => image(c, c.n(2)));
add(P, "GdipCloneImage", 2, (c) => { const from = known(c); return from ? image(c, c.n(1), { ...from, pixels: 0, uses: 1 }) : INVALID_PARAMETER; });
add(P, "GdipCloneBitmapAreaI", 7, (c) => { const from = c.m.handles.get(c.n(5)); return image(c, c.n(6), { ...from, kind: "image", pixels: 0, uses: 1, width: signed(c.d(2)), height: signed(c.d(3)), format: c.d(4) }); });
add(P, "GdipGetImageThumbnail", 6, (c) => image(c, c.n(3), { width: signed(c.d(1)) || 120, height: signed(c.d(2)) || 120 }));
const tell = (names, read) => add(P, names, 2, (c) => { const from = known(c); if (!from || !c.n(1)) return INVALID_PARAMETER; c.m.put32(c.n(1), read(from)); return 0; });
tell("GdipGetImageWidth", (from) => from.width ?? from.bitmap?.width ?? 1920);
tell("GdipGetImageHeight", (from) => from.height ?? from.bitmap?.height ?? 1080);
tell("GdipGetImagePixelFormat", (from) => from.format ?? ARGB);
tell("GdipGetImageType", () => 1);
tell("GdipGetImagePaletteSize", () => 8);
const real = (names, count, at, value) => add(P, names, count, (c) => { if (!c.n(at)) return INVALID_PARAMETER; c.m.write(c.n(at), floats([value])); return 0; });
real("GdipGetImageHorizontalResolution GdipGetImageVerticalResolution GdipGetDpiX GdipGetDpiY", 2, 1, 96);
real("GdipGetFontSize", 2, 1, 9);
real("GdipGetFontHeight", 3, 2, 15);
real("GdipGetPenWidth GdipGetPageScale", 2, 1, 1);
add(P, "GdipGetImageDimension", 3, (c) => { const from = known(c); if (!from) return INVALID_PARAMETER; c.m.write(c.n(1), floats([from.width ?? 1920])); c.m.write(c.n(2), floats([from.height ?? 1080])); return 0; });
add(P, "GdipGetImageBounds", 3, (c) => { const from = known(c); if (!from) return INVALID_PARAMETER; c.m.write(c.n(1), floats([0, 0, from.width ?? 1920, from.height ?? 1080])); c.m.put32(c.n(2), 2); return 0; });
add(P, "GdipGetImagePalette", 3, (c) => { c.m.write(c.n(1), new Uint8Array(8)); return 0; });
const PNG_FORMAT = Uint8Array.of(0xaf, 0x3c, 0x6b, 0xb9, 0x28, 0x07, 0xd3, 0x11, 0x9d, 0x7b, 0, 0, 0xf8, 0x1e, 0xf3, 0x2e), ONE_PAGE = Uint8Array.of(0xdc, 0x65, 0x62, 0x74, 0x2a, 0xb8, 0x6a, 0x4b, 0xb1, 0xf5, 0xe6, 0xc1, 0x8e, 0x2a, 0x7a, 0x74);
add(P, "GdipGetImageRawFormat", 2, (c) => { c.m.write(c.n(1), PNG_FORMAT); return 0; });
add(P, "GdipImageGetFrameDimensionsList", 3, (c) => { if (c.d(2)) c.m.write(c.n(1), ONE_PAGE); return 0; });
add(P, "GdipImageGetFrameDimensionsCount", 2, (c) => { c.m.put32(c.n(1), 1); return 0; });
add(P, "GdipImageGetFrameCount", 3, (c) => { c.m.put32(c.n(2), 1); return 0; });
add(P, "GdipGetPropertyItemSize", 3, (c) => { c.m.put32(c.n(2), 0); return NO_PROPERTY; });
add(P, "GdipGetPropertyItem", 4, steady(NO_PROPERTY));
add(P, "GdipBitmapLockBits", 5, (c) => {
  const from = known(c), at = c.n(4), { m } = c;
  if (!from || !at) return INVALID_PARAMETER;
  const wide = from.width ?? from.bitmap?.width ?? 1920, high = from.height ?? from.bitmap?.height ?? 1080;
  const [left, top, width, height] = c.n(1) ? [0, 4, 8, 12].map((n) => signed(m.u32(c.n(1) + n))) : [0, 0, wide, high], format = c.d(3) || from.format || ARGB, stride = from.stride || strideOf(wide, format);
  if (left < 0 || top < 0 || width < 1 || height < 1 || left + width > wide || top + height > high) return INVALID_PARAMETER;
  const size = Math.abs(stride) * high;
  if (size > LARGEST) return OUT_OF_MEMORY;
  if (!from.pixels || from.lockedSize < size) { from.pixels = m.pages(Math.max(size, 16)); from.lockedSize = size; }
  if (!from.pixels) return OUT_OF_MEMORY;
  [width, height, stride, format].forEach((value, i) => m.put32(at + i * 4, value));
  m.putPtr(at + 16, from.pixels + top * stride + Math.floor((left * depthOf(format)) / 8));
  m.putPtr(at + 16 + m.word, 0);
  return 0;
});
add(P, "GdipBitmapGetPixel", 4, (c) => { const from = known(c); c.m.put32(c.n(3), from?.pixels && depthOf(from.format) === 32 ? c.m.u32(from.pixels + signed(c.d(2)) * (from.stride || strideOf(from.width, from.format)) + signed(c.d(1)) * 4) : 0xffffffff); return 0; });
add(P, "GdipCreateHBITMAPFromBitmap", 3, (c) => { const from = known(c); if (!from) return INVALID_PARAMETER; c.m.putPtr(c.n(1), c.m.open({ kind: "bitmap", width: from.width ?? 1920, height: from.height ?? 1080, screen: from.bitmap?.screen })); return 0; });
add(P, "GdipCreateHICONFromBitmap", 2, (c) => { c.m.putPtr(c.n(1), 0x9300); return 0; });
add(P, "GdipGetFamilyName", 3, (c) => { c.m.putString(c.n(1), "Segoe UI", true); return 0; });
for (const [name, value] of [["EmHeight", 2048], ["CellAscent", 2210], ["CellDescent", 514], ["LineSpacing", 2724]]) add(P, `GdipGet${name}`, 3, (c) => { c.m.put16(c.n(2), value); return 0; });
add(P, "GdipIsStyleAvailable", 3, (c) => { c.m.put32(c.n(2), 1); return 0; });
add(P, "GdipIsMatrixInvertible", 2, (c) => { c.m.put32(c.n(1), 1); return 0; });
add(P, "GdipGetMatrixElements", 2, (c) => { c.m.write(c.n(1), floats([1, 0, 0, 1, 0, 0])); return 0; });
add(P, "GdipMeasureString", 9, (c) => {
  const { m } = c, text = signed(c.d(2)) < 0 ? c.s(1, true) : c.s(1, true).slice(0, c.d(2)), place = c.n(4) ? [0, 4].map((n) => single(m.u32(c.n(4) + n))) : [0, 0], lines = text.split("\n");
  if (c.n(6)) m.write(c.n(6), floats([...place, Math.max(...lines.map((line) => line.length)) * 7, lines.length * 16]));
  if (c.n(7)) m.put32(c.n(7), text.length);
  if (c.n(8)) m.put32(c.n(8), lines.length);
  return 0;
});
add(P, "GdipGetDC", 2, (c) => { c.m.putPtr(c.n(1), c.m.open({ kind: "dc" })); return 0; });
add(P, "GdiplusNotificationHook", 1, (c) => { c.m.putPtr(c.n(0), 1); return 0; });

const NO_THEME = 0x80070006;
returns(X, NO_THEME, [["GetThemePartSize", 7], ["DrawThemeEdge", 8], ["DrawThemeBackground", 6], ["DrawThemeIcon", 7], ["DrawThemeTextEx DrawThemeText", 9], ["GetThemeBackgroundContentRect GetThemeBackgroundExtent", 6], ["GetThemeColor GetThemeBool GetThemeInt GetThemeEnumValue GetThemePosition", 5], ["GetThemeFont GetThemeMetric", 6], ["GetThemeMargins", 7], ["GetThemeTransitionDuration", 6], ["GetThemeTextExtent", 9], ["GetThemeTextMetrics", 5], ["GetThemeRect", 5], ["GetThemeSysString", 4], ["GetThemeBackgroundRegion", 6], ["GetThemeFilename", 6], ["GetThemeIntList", 5], ["GetThemePropertyOrigin", 5], ["BufferedPaintClear BufferedPaintMakeOpaque", 2], ["BufferedPaintSetAlpha", 3], ["GetBufferedPaintBits", 3]]);
add(X, "DrawThemeBackgroundEx", 6, steady(NO_THEME));
returns(X, 0, [["OpenThemeDataForDpi OpenThemeDataEx", 3], ["IsThemeBackgroundPartiallyTransparent IsThemePartDefined", 3], ["GetWindowTheme", 1], ["BeginBufferedPaint", 5], ["EndBufferedPaint EndBufferedAnimation", 2], ["BeginBufferedAnimation", 8], ["BufferedPaintRenderAnimation", 2], ["BufferedPaintStopAllAnimations", 1], ["EnableThemeDialogTexture", 2], ["SetWindowThemeAttribute", 4], ["DrawThemeParentBackground", 3], ["DrawThemeParentBackgroundEx", 4], ["GetThemeAppProperties", 0], ["SetThemeAppProperties", 1], ["EnableTheming", 1], ["GetBufferedPaintTargetDC GetBufferedPaintDC", 1], ["GetThemeSysColorBrush", 2], ["GetThemeSysBool GetThemeSysSize", 2], ["IsCompositionActive", 0]]);
add(X, "GetThemeSysColor", 2, steady(0xffffff));
add(X, "GetCurrentThemeName", 6, steady(0x80070490));

returns(U, 1, [["DestroyCaret", 0], ["HideCaret ShowCaret LockWindowUpdate ClipCursor SetKeyboardState UnregisterDeviceNotification UnregisterPowerSettingNotification UnregisterSuspendResumeNotification LockSetForegroundWindow CloseGestureInfoHandle", 1], ["SetMenuInfo PhysicalToLogicalPoint LogicalToPhysicalPoint PhysicalToLogicalPointForPerMonitorDPI LogicalToPhysicalPointForPerMonitorDPI SetWindowContextHelpId SetMenuContextHelpId", 2], ["InvalidateRgn SetMenuDefaultItem SetSysColors", 3], ["CreateCaret", 4], ["CheckMenuRadioItem SetMenuItemBitmaps SetGestureConfig", 5], ["AdjustWindowRectExForDpi", 5], ["ScrollDC", 7], ["GrayString*", 9]]);
add(U, "BeginDeferWindowPos", 1, steady(0x9930));
add(U, "DeferWindowPos", 8, (c) => c.n(0));
add(U, "EndDeferWindowPos", 1, steady(1));
add(U, "GetNextDlgTabItem GetNextDlgGroupItem", 3, (c) => c.n(1));
add(U, "GetMessageTime", 0, (c) => Math.floor(c.m.now()) & 0x7fffffff);
add(U, "IsMenu", 1, (c) => (c.n(0) ? 1 : 0));
returns(U, 0, [["TrackPopupMenuEx", 6], ["ChildWindowFromPointEx", 4], ["RealChildWindowFromPoint", 3], ["WindowFromDC GetWindowContextHelpId GetMenuContextHelpId", 1], ["GetMenuInfo GetGestureInfo", 2], ["GetClipboardFormatName*", 3], ["ChangeClipboardChain", 2], ["DefRawInputProc", 3], ["ChangeDisplaySettingsEx*", 5], ["EndMenu", 0], ["GetScrollBarInfo", 3], ["GetMenuItemRect", 4], ["GetMenuBarInfo", 4], ["UnpackDDElParam", 4]]);
add(U, "GetComboBoxInfo", 2, (c) => c.fail(1400));
add(U, "GetMenuDefaultItem", 3, (c) => c.fail(1456, 0xffffffff));
add(U, "GetMenuCheckMarkDimensions", 0, steady(0x000f000f));
add(U, "GetGuiResources", 2, (c) => [24, 31, 40, 38][c.d(1)] ?? 0);
add(U, "RegisterDeviceNotification*", 3, (c) => c.m.open({ kind: "notice" }));
add(U, "RegisterPowerSettingNotification", 3, (c) => c.m.open({ kind: "notice" }));
add(U, "RegisterSuspendResumeNotification", 2, (c) => c.m.open({ kind: "notice" }));
add(U, "ReuseDDElParam", 5, (c) => c.n(4));
add(U, "GetKeyboardLayoutName*", 1, (c) => { c.m.putString(c.n(0), "00000409", c.wide); return 1; });
add(U, "VkKeyScanEx*", 2, (c) => c.d(0) & 255);
add(U, "SystemParametersInfoForDpi", 5, (c) => APIS.SystemParametersInfoW[1](c));
add(U, "OemToCharBuff*", 3, (c) => { c.m.write(c.n(1), c.m.encode(latin(c.data(c.n(0), c.d(2))), c.wide, false)); return 1; });
add(U, "CharToOemBuff*", 3, (c) => { const data = c.data(c.n(0), c.d(2) * (c.wide ? 2 : 1)); c.m.write(c.n(1), c.wide ? data.filter((_, i) => i % 2 === 0) : data); return 1; });
const box = (c, i) => [0, 4, 8, 12].map((n) => signed(c.m.u32(c.n(i) + n)));
add(U, "SubtractRect", 3, (c) => {
  const a = box(c, 1), b = box(c, 2);
  if (b[0] <= a[0] && b[2] >= a[2]) { if (b[1] <= a[1] && b[3] > a[1]) a[1] = Math.min(b[3], a[3]); else if (b[3] >= a[3] && b[1] < a[3]) a[3] = Math.max(b[1], a[1]); }
  else if (b[1] <= a[1] && b[3] >= a[3]) { if (b[0] <= a[0] && b[2] > a[0]) a[0] = Math.min(b[2], a[2]); else if (b[2] >= a[2] && b[0] < a[2]) a[2] = Math.max(b[0], a[0]); }
  const none = a[0] >= a[2] || a[1] >= a[3];
  (none ? [0, 0, 0, 0] : a).forEach((value, n) => c.m.put32(c.n(0) + n * 4, value));
  return none ? 0 : 1;
});
add(U, "TabbedTextOut*", 8, (c) => ((16 << 16) | ((signed(c.d(4)) * 7) & 0xffff)) >>> 0);
add(U, "GetTabbedTextExtent*", 5, (c) => ((16 << 16) | ((signed(c.d(2)) * 7) & 0xffff)) >>> 0);
const INPUTS = [{ at: 0x10041, type: 0, path: "\\\\?\\HID#VID_046D&PID_C077#7&1f2d3a4b&0&0000#{378de44c-56ef-11d1-bc8c-00a0c91405dd}" }, { at: 0x10043, type: 1, path: "\\\\?\\HID#VID_046D&PID_C31C&MI_00#8&2c1e5d6f&0&0000#{884b96c3-56ef-11d1-bc8c-00a0c91405dd}" }];
add(U, "GetRawInputDeviceList", 3, (c) => {
  const room = c.m.u32(c.n(1));
  c.m.put32(c.n(1), INPUTS.length);
  if (!c.n(0)) return 0;
  if (room < INPUTS.length) return c.fail(122, 0xffffffff);
  INPUTS.forEach((input, i) => { c.m.putPtr(c.n(0) + i * c.m.word * 2, input.at); c.m.put32(c.n(0) + i * c.m.word * 2 + c.m.word, input.type); });
  return INPUTS.length;
});
add(U, "GetRawInputDeviceInfo*", 4, (c) => {
  const input = INPUTS.find((one) => one.at === c.n(0)), kind = c.d(1), room = c.m.u32(c.n(3));
  if (!input) return c.fail(6, 0xffffffff);
  if (kind !== 0x20000007 && kind !== 0x2000000b) return 0;
  const need = kind === 0x20000007 ? input.path.length + 1 : 32;
  if (!c.n(2) || room < need) { c.m.put32(c.n(3), need); return c.n(2) ? c.fail(122, 0xffffffff) : 0; }
  if (kind === 0x20000007) { c.m.putString(c.n(2), input.path, c.wide); return need; }
  c.m.write(c.n(2), new Uint8Array(32));
  [32, input.type, ...(input.type ? [0x51, 0, 1, 12, 3, 104] : [2, 5, 0, 0])].forEach((value, i) => c.m.put32(c.n(2) + i * 4, value));
  return 32;
});

const SIMPLE = 2, REGION = 0x9220, CHARSETS = { 0: 1252, 238: 1250, 204: 1251, 161: 1253, 162: 1254, 177: 1255, 178: 1256, 186: 1257, 128: 932, 134: 936, 129: 949, 136: 950 };
returns(G, REGION, [["CreateRoundRectRgn", 6], ["CreatePolygonRgn", 3], ["CreatePolyPolygonRgn", 4], ["ExtCreateRegion", 3], ["CreateEllipticRgn", 4], ["CreateEllipticRgnIndirect", 1], ["CreateDIBPatternBrush", 2], ["CreateDIBPatternBrushPt", 2]] );
add(G, "OffsetRgn", 3, (c) => (c.n(0) ? SIMPLE : 0));
returns(G, 1, [["SetRectRgn", 5], ["RectInRegion", 2], ["OffsetViewportOrgEx OffsetWindowOrgEx", 4], ["ScaleViewportExtEx ScaleWindowExtEx", 6], ["ChoosePixelFormat", 2], ["SetPixelFormat", 3], ["AddFontResource*", 1], ["RemoveFontResource*", 1], ["RemoveFontResourceEx*", 3], ["RemoveFontMemResourceEx", 1], ["AngleArc", 6], ["PlayMetaFile", 2], ["LineDDA", 6], ["PolyPolyline", 4], ["GdiAlphaBlend GdiTransparentBlt", 11], ["GdiGradientFill", 6]]);
returns(G, 0, [["GetRandomRgn", 3], ["Escape", 5], ["PtInRegion", 3], ["EqualRgn", 2], ["GetEnhMetaFileDescription*", 3], ["GetBoundsRect", 3], ["SetBoundsRect", 3]]);
add(G, "SetDCBrushColor SetDCPenColor", 2, (c) => (c.n(0) ? 0xffffff : c.fail(6, 0xffffffff)));
add(G, "SetDIBits", 7, (c) => c.d(3));
add(G, "SetPaletteEntries", 4, (c) => c.d(2));
add(G, "EnumFonts*", 4, steady(1));
add(G, "GetFontData", 5, (c) => c.fail(0, 0xffffffff));
add(G, "CloseEnhMetaFile CloseMetaFile", 1, (c) => (c.n(0) ? 0x9240 : 0));
add(G, "CreateEnhMetaFile*", 4, (c) => c.m.open({ kind: "dc" }));
add(G, "CreateMetaFile*", 1, (c) => c.m.open({ kind: "dc" }));
add(G, "CopyMetaFile*", 2, (c) => c.n(0));
add(G, "CreateBitmapIndirect", 1, (c) => { const at = c.n(0), { m } = c; return m.open({ kind: "bitmap", width: signed(m.u32(at + 4)), height: signed(m.u32(at + 8)), depth: m.u16(at + 16) * m.u16(at + 18) || 1 }); });
add(G, "GetObjectType", 1, (c) => { const { kind } = handleOf(c) ?? {}; return kind === "dc" ? 10 : kind === "bitmap" ? 7 : c.n(0) >= 0x9200 && c.n(0) < 0x9400 ? 2 : c.fail(6); });
add(G, "GetRegionData", 3, (c) => { if (!c.n(2)) return 32; if (c.d(1) < 32) return 0; c.m.write(c.n(2), new Uint8Array(32)); c.m.put32(c.n(2), 32); c.m.put32(c.n(2) + 4, 1); return 32; });
add(G, "TranslateCharsetInfo", 3, (c) => {
  const wanted = c.n(0), found = Object.entries(CHARSETS).find(([set, page]) => (c.d(2) === 1 ? Number(set) === wanted : c.d(2) === 2 ? page === wanted : true));
  if (!found) return c.fail(87);
  c.m.write(c.n(1), new Uint8Array(32)); c.m.put32(c.n(1), Number(found[0])); c.m.put32(c.n(1) + 4, found[1]);
  return 1;
});
add(G, "GetCharABCWidthsFloat*", 4, (c) => { for (let i = 0; i <= Math.min(c.d(2) - c.d(1), 4096); i++) c.m.write(c.n(3) + i * 12, floats([0, 7, 0])); return 1; });

add(C, "ImageList_GetIconSize", 3, (c) => { const list = handleOf(c); if (!list) return 0; c.m.put32(c.n(1), list.width ?? 16); c.m.put32(c.n(2), list.height ?? 16); return 1; });
add(C, "ImageList_DrawIndirect", 1, steady(1));
add(C, "ImageList_GetImageInfo", 3, (c) => { c.m.write(c.n(2), new Uint8Array(c.m.word * 2 + 24)); return 0; });
add(C, "LoadIconMetric", 4, (c) => { c.m.putPtr(c.n(3), 0x9300); return 0; });
add(C, "LoadIconWithScaleDown", 5, (c) => { c.m.putPtr(c.n(4), 0x9300); return 0; });
returns(I, 0, [["ImmGetCompositionString*", 4], ["ImmSetCompositionWindow ImmSetCandidateWindow ImmGetCompositionWindow", 2], ["ImmSetCompositionString*", 6], ["ImmGetConversionStatus ImmSetConversionStatus", 3], ["ImmSetOpenStatus", 2], ["ImmSetCompositionFont*", 2], ["ImmGetCompositionFont*", 2], ["ImmNotifyIME", 4], ["ImmAssociateContextEx", 3], ["ImmAssociateContext", 2], ["ImmGetCandidateList*", 4], ["ImmGetCandidateWindow", 3], ["ImmGetOpenStatus", 1], ["ImmGetIMEFileName*", 3], ["ImmEscape*", 4], ["ImmGetProperty", 2], ["ImmGetVirtualKey ImmDestroyContext", 1], ["ImmGetDescription*", 3], ["ImmGetDefaultIMEWnd", 1]]);
returns("dwmapi.dll", 0, [["DwmDefWindowProc", 5]]);
add("dwmapi.dll", "DwmGetColorizationColor", 2, (c) => { c.m.put32(c.n(0), 0xc40078d7); c.m.put32(c.n(1), 0); return 0; });
plain(() => 1, "wglMakeCurrent");
