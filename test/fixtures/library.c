#include <windows.h>
#include <stdio.h>

static __thread int own = 5;
static int ready;
BOOL WINAPI DllMain(HINSTANCE base, DWORD reason, void *extra) { if (reason == DLL_PROCESS_ATTACH) ready = 1; return TRUE; }
__declspec(dllexport) int answer(int value) { own += ready; return value * own; }
