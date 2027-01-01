#include <windows.h>
#include <cstdio>
#pragma comment(lib, "gdi32.lib")
int main() {
  SetLastError(0); SelectClipRgn(0, 0); DWORD once = GetLastError();
  SetLastError(0); SetROP2(0, 0); DWORD other = GetLastError();
  SetLastError(0); for (int i = 1; i < 5318; i++) SetROP2(0, 0); DWORD many = GetLastError();
  SetROP2(0, 0); SelectClipRgn(0, 0); DWORD last = GetLastError();
  printf("%lu %lu %lu %lu\n", once, other, many, last);
}
