#include <windows.h>
#include <shlwapi.h>
#include <fdi.h>
#include <gdiplus.h>
#include <oleauto.h>
#include <msi.h>
#include <msiquery.h>
#include <rpc.h>
#include <stdio.h>
#include <io.h>
#include <fcntl.h>
#include <math.h>
#include <locale.h>
#include "utilities.h"
#pragma comment(lib, "shlwapi.lib")
#pragma comment(lib, "cabinet.lib")
#pragma comment(lib, "gdiplus.lib")
#pragma comment(lib, "oleaut32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "msi.lib")
#pragma comment(lib, "rpcrt4.lib")
#pragma comment(lib, "gdi32.lib")
static unsigned position, sum, amount;
FNALLOC(take) { return malloc(cb); }
FNFREE(leave) { free(pv); }
FNOPEN(start) { position = 0; return 5; }
FNREAD(more) { unsigned rest = sizeof packed - position; if (cb > rest) cb = rest; memcpy(pv, packed + position, cb); position += cb; return cb; }
FNWRITE(save) { for (unsigned i = 0; i < cb; i++) sum = sum * 31 + ((unsigned char *)pv)[i]; amount += cb; return cb; }
FNCLOSE(stop) { return 0; }
FNSEEK(jump) { position = seektype == 0 ? dist : seektype == 1 ? position + dist : sizeof packed + dist; return position; }
FNFDINOTIFY(tell) {
  if (fdint == fdintCOPY_FILE) { sum = amount = 0; return 9; }
  if (fdint == fdintCLOSE_FILE_INFO) { printf("file %s %u %08x\n", pfdin->psz1, amount, sum); return TRUE; }
  return 0;
}
int main() {
  ERF error = {}; HFDI open = FDICreate(take, leave, start, more, save, stop, jump, cpuUNKNOWN, &error); FDICABINETINFO about = {}; position = 0;
  int known = FDIIsCabinet(open, 5, &about);
  printf("cabinet %d files %d folders %d\n", known, about.cFiles, about.cFolders);
  char name[] = "a.cab", folder[] = "";
  int done = FDICopy(open, name, folder, 0, tell, 0, 0); printf("copied %d closed %d\n", done, FDIDestroy(open));
  wchar_t path[300]; PathRelativePathToW(path, L"C:\\one\\two", FILE_ATTRIBUTE_DIRECTORY, L"C:\\one\\three\\a.txt", 0); printf("relative %ls\n", path);
  wcscpy(path, L"C:\\one\\two"); PathStripToRootW(path); printf("root %ls %d %d\n", path, PathIsRootW(L"C:\\"), PathIsRootW(L"C:\\a"));
  wchar_t line[] = L"\"C:\\a b\\c.exe\" /x"; PathRemoveArgsW(line); printf("bare %ls\n", line);
  DWORD room = 300; HRESULT made = PathCreateFromUrlW(L"file:///C:/a%20b/c.txt", path, &room, 0); printf("local %lx %ls %lu\n", made, path, room);
  room = 3; printf("small %lx\n", UrlUnescapeW((wchar_t *)L"a%20bcdef", path, &room, 0));
  SAFEARRAYBOUND sizes[2] = {{3, 0}, {4, 1}}; SAFEARRAY *grid = SafeArrayCreate(VT_I4, 2, sizes); long where[2] = {2, 4}, value = 77, back = 0, low = 0, high = 0;
  SafeArrayPutElement(grid, where, &value); SafeArrayGetElement(grid, where, &back); SafeArrayGetLBound(grid, 2, &low); SafeArrayGetUBound(grid, 2, &high);
  printf("grid %ld dims %u size %u bounds %ld %ld free %lx\n", back, SafeArrayGetDim(grid), SafeArrayGetElemsize(grid), low, high, SafeArrayDestroy(grid));
  VARIANT from, to; VariantInit(&from); VariantInit(&to); from.vt = VT_I4; from.lVal = 1234; HRESULT turned = VariantChangeType(&to, &from, 0, VT_BSTR); printf("text %lx %ls\n", turned, to.bstrVal); VariantClear(&to);
  long number = 0; turned = VarI4FromStr(L"  42 ", LOCALE_USER_DEFAULT, 0, &number); HRESULT bad = VarI4FromStr(L"tea", LOCALE_USER_DEFAULT, 0, &back); printf("number %lx %ld bad %lx\n", turned, number, bad);
  ULONG_PTR token; Gdiplus::GdiplusStartupInput input; Gdiplus::GdiplusStartup(&token, &input, 0);
  { Gdiplus::Bitmap picture(20, 10, PixelFormat32bppARGB); Gdiplus::BitmapData data = {}; Gdiplus::Rect all(0, 0, 20, 10); Gdiplus::Status locked = picture.LockBits(&all, Gdiplus::ImageLockModeRead, PixelFormat32bppARGB, &data); printf("picture %u %u locked %d stride %d\n", picture.GetWidth(), picture.GetHeight(), locked, data.Stride); picture.UnlockBits(&data); }
  Gdiplus::GdiplusShutdown(token);
  MSIHANDLE record = MsiCreateRecord(2); MsiRecordSetStringW(record, 0, L"[1] and [2]"); MsiRecordSetStringW(record, 1, L"tea"); MsiRecordSetInteger(record, 2, 5); room = 300; MsiFormatRecordW(0, record, path, &room); printf("record %ls %lu\n", path, room); MsiCloseHandle(record);
  RPC_WSTR text = 0; RpcStringBindingComposeW(0, (RPC_WSTR)L"ncalrpc", 0, (RPC_WSTR)L"tea", 0, &text); printf("binding %ls\n", (wchar_t *)text); RpcStringFreeW(&text);
  HRSRC none = FindResourceW(0, L"none", (LPCWSTR)RT_RCDATA); HANDLE update = BeginUpdateResourceW(L"C:\\none.exe", FALSE); printf("resource %d %d %lu\n", none != 0, update != 0, GetLastError());
  printf("bad pointer %d good pointer %d\n", IsBadReadPtr((void *)16, 4), IsBadReadPtr(&room, 4));
  volatile double base = 2, power = 10; volatile float half = 0.5f; printf("math %.1f %.3f %.3f\n", pow(base, power), (double)sinf(half), fmod(power, 3.0));
  int flags = IS_TEXT_UNICODE_UNICODE_MASK; printf("unicode %d\n", IsTextUnicode(L"some longer plain text", 44, &flags));
  WIN32_FIND_STREAM_DATA stream; GetModuleFileNameW(0, path, 300); HANDLE streams = FindFirstStreamW(path, FindStreamInfoStandard, &stream, 0); BOOL again = FindNextStreamW(streams, &stream); printf("stream %ls %d %lu\n", stream.cStreamName, again, GetLastError());
}
