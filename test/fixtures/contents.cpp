#include <windows.h>
#include <shlwapi.h>
#include <cstdio>
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "shlwapi.lib")
static BOOL CALLBACK language(HMODULE, LPCWSTR, LPCWSTR, WORD id, LONG_PTR) { printf("  language %u\n", id); return TRUE; }
static BOOL CALLBACK name(HMODULE module, LPCWSTR type, LPWSTR id, LONG_PTR seen) {
  if (IS_INTRESOURCE(id)) printf(" name %u\n", (unsigned)(ULONG_PTR)id); else printf(" name %ls\n", id);
  EnumResourceLanguagesW(module, type, id, language, 0);
  HRSRC found = FindResourceW(module, id, type);
  printf("  size %lu\n", SizeofResource(module, found)); ++*(int*)seen; return TRUE;
}
static BOOL CALLBACK kind(HMODULE module, LPWSTR type, LONG_PTR seen) {
  if (IS_INTRESOURCE(type)) return TRUE;
  printf("type %ls\n", type); return EnumResourceNamesW(module, type, name, seen);
}
int main() {
  int seen = 0; EnumResourceTypesW(0, kind, (LONG_PTR)&seen);
  printf("seen %d missing %d error %lu\n", seen, EnumResourceNamesW(0, L"NOTHING", name, (LONG_PTR)&seen), GetLastError());
  printf("nt %d server %d wow %d\n", IsOS(OS_NT), IsOS(OS_ANYSERVER), IsOS(OS_WOW6432));
}
