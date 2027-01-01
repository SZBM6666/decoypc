#include "guard.h"
#include <shellapi.h>
static BOOL CALLBACK on_window(HWND window, LPARAM total) { ++*(int *)total; return TRUE; }
static BOOL CALLBACK on_monitor(HMONITOR monitor, HDC screen, LPRECT area, LPARAM total) {
    MONITORINFO about = {sizeof about}; GetMonitorInfoA(monitor, &about);
    *(int *)total += area->right == 1920 && area->bottom == 1080 && about.dwFlags == MONITORINFOF_PRIMARY;
    return TRUE;
}
static int admin(void) {
    BOOL yes = 0; PSID group = 0; SID_IDENTIFIER_AUTHORITY nt = SECURITY_NT_AUTHORITY;
    AllocateAndInitializeSid(&nt, 2, 32, 544, 0, 0, 0, 0, 0, 0, &group);
    CheckTokenMembership(0, group, &yes);
    return yes;
}
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    if (count > 1) { HANDLE out = CreateFileA("C:\\Users\\Public\\rights.txt", GENERIC_WRITE, 0, 0, CREATE_ALWAYS, 0, 0); DWORD done; WriteFile(out, admin() ? "admin" : "plain", 5, &done, 0); CloseHandle(out); return 0; }
    int own = 0, screens = 0; DWORD old = 77;
    HWND window = CreateWindowExA(0, "STATIC", "own", WS_OVERLAPPED, 0, 0, 10, 10, 0, 0, 0, 0);
    EnumThreadWindows(GetCurrentThreadId(), on_window, (LPARAM)&own);
    EnumDisplayMonitors(0, 0, on_monitor, (LPARAM)&screens);
    say("windows %d %d screens %d\n", window != 0, own, screens);
    UINT a = SetErrorMode(0x400), b = SetErrorMode(SEM_FAILCRITICALERRORS), c = SetErrorMode(0);
    say("modes %d %d %d %d\n", a, b, c, GetErrorMode());
    SetThreadErrorMode(SEM_NOOPENFILEERRORBOX, &old);
    say("thread %d %d %d\n", (int)old, (int)GetThreadErrorMode(), GetErrorMode());
    char path[MAX_PATH], line[16] = ""; DWORD done = 0; GetModuleFileNameA(0, path, sizeof path);
    SHELLEXECUTEINFOA run = {sizeof run}; run.fMask = SEE_MASK_NOCLOSEPROCESS; run.lpVerb = "runas"; run.lpFile = path; run.lpParameters = "again";
    ShellExecuteExA(&run); WaitForSingleObject(run.hProcess, 5000);
    HANDLE in = CreateFileA("C:\\Users\\Public\\rights.txt", GENERIC_READ, 0, 0, OPEN_EXISTING, 0, 0); ReadFile(in, line, 5, &done, 0);
    say("rights %d %s\n", admin(), line);
    return 0;
}
