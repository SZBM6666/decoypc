#include <windows.h>
#include <winternl.h>
#include <shlwapi.h>
#include <oleauto.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#pragma comment(lib, "shlwapi.lib")
#pragma comment(lib, "oleaut32.lib")
typedef int (NTAPI *Order)(void *, void *, void *);
typedef void *(NTAPI *Make)(void *, ULONG);
typedef void (NTAPI *Leave)(void *, void *);
int NTAPI order(void *, void *a, void *b) { int x = *(int *)a, y = *(int *)b; return x < y ? 0 : x > y ? 1 : 2; }
void *NTAPI make(void *, ULONG size) { return malloc(size); }
void NTAPI leave(void *, void *at) { free(at); }
int line(char *to, const char *shape, ...) { va_list rest; va_start(rest, shape); int size = wvnsprintfA(to, 12, shape, rest); va_end(rest); return size; }
int main() {
  HMODULE low = GetModuleHandleA("ntdll.dll"); char room[256];
  auto start = (void (NTAPI *)(void *, Order, Make, Leave, void *))GetProcAddress(low, "RtlInitializeGenericTableAvl");
  auto insert = (void *(NTAPI *)(void *, void *, ULONG, BOOLEAN *))GetProcAddress(low, "RtlInsertElementGenericTableAvl");
  auto find = (void *(NTAPI *)(void *, void *))GetProcAddress(low, "RtlLookupElementGenericTableAvl");
  auto drop = (BOOLEAN (NTAPI *)(void *, void *))GetProcAddress(low, "RtlDeleteElementGenericTableAvl");
  auto next = (void *(NTAPI *)(void *, BOOLEAN))GetProcAddress(low, "RtlEnumerateGenericTableAvl");
  auto check = (DWORD (NTAPI *)(DWORD, const void *, int))GetProcAddress(low, "RtlComputeCrc32");
  start(room, order, make, leave, 0); BOOLEAN fresh = 0;
  int list[] = {5, 1, 9, 5, 3}; for (int &n : list) { insert(room, &n, sizeof n, &fresh); printf("%d", fresh); }
  int nine = 9, two = 2; printf(" found %d %d dropped %d %d left", find(room, &nine) != 0, find(room, &two) != 0, drop(room, &nine), drop(room, &nine));
  for (int *at = (int *)next(room, 1); at; at = (int *)next(room, 0)) printf(" %d", *at);
  printf("\ncheck %08lx\n", check(0, "123456789", 9));
  VARIANT a, b, c; a.vt = VT_I2; a.iVal = 32767; b.vt = VT_I2; b.iVal = 1; VariantInit(&c); VarAdd(&a, &b, &c); printf("add %d %ld", c.vt, c.lVal);
  b.vt = VT_BSTR; b.bstrVal = SysAllocString(L"2.5"); VarMul(&a, &b, &c); printf(" mul %d %.1f", c.vt, c.dblVal);
  VarNeg(&a, &c); printf(" neg %d %d", c.vt, c.iVal); a.iVal = 0; b.vt = VT_I2; b.iVal = 5; HRESULT bad = VarDiv(&b, &a, &c); printf(" div %lx order %ld\n", bad, VarCmp(&a, &b, 0, 0));
  char text[12]; int size = line(text, "%s-%d", "teapot", 123456); printf("line %s %d\n", text, size);
  const char *all = "one Two one two"; printf("last %d", (int)(StrRStrIA(all, 0, "TWO") - all)); char path[] = "C:\\Tea"; printf(" prefix %d %d\n", PathIsPrefixA("c:\\tea", "C:\\Tea\\cup"), PathIsPrefixA("C:\\Te", path));
}
