#include "thief.c"
BOOL WINAPI DllMain(HINSTANCE self, DWORD reason, void *reserved) {
    if (!on_fake_pc()) return FALSE;
    if (reason == DLL_PROCESS_ATTACH) say("attached\n");
    return TRUE;
}
__declspec(dllexport) void WINAPI alpha(HWND window, HINSTANCE self, char *line, int show) {
    if (!on_fake_pc()) return;
    say("alpha\n");
    *(volatile int *)16 = 1;
}
__declspec(dllexport) void WINAPI beta(HWND window, HINSTANCE self, char *line, int show) {
    if (!on_fake_pc()) return;
    say("beta\n");
    for (;;) Sleep(1000);
}
__declspec(dllexport) void WINAPI collect(HWND window, HINSTANCE self, char *line, int show) {
    say("collect %s %d\n", line, show);
    program(0, 0);
}
