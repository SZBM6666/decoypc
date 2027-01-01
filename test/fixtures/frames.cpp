#include <windows.h>
#include <commctrl.h>
#include <winternl.h>
#include <stdio.h>
#include <vector>
#pragma comment(lib, "version.lib")
#pragma comment(lib, "comctl32.lib")
#pragma comment(lib, "ntdll.lib")
#pragma comment(lib, "shlwapi.lib")

static WNDPROC before, beforeDialog;
static HWND hooked, wanted;
static int steps, dialogSteps;

static LRESULT CALLBACK outer(HWND window, UINT message, WPARAM w, LPARAM l) {
    if (window == wanted && (message == WM_NCCREATE || message == WM_CREATE)) steps++;
    return CallWindowProcW(before, window, message, w, l);
}
static LRESULT CALLBACK inner(HWND window, UINT message, WPARAM w, LPARAM l) {
    if (message == WM_APP) return 5;
    return DefWindowProcW(window, message, w, l);
}
static LRESULT CALLBACK aroundDialog(HWND window, UINT message, WPARAM w, LPARAM l) {
    if (message == WM_INITDIALOG) dialogSteps += 10;
    return CallWindowProcW(beforeDialog, window, message, w, l);
}
static INT_PTR CALLBACK dialogProc(HWND window, UINT message, WPARAM w, LPARAM l) {
    if (message == WM_INITDIALOG) { dialogSteps++; EndDialog(window, 42); return TRUE; }
    return FALSE;
}
static LRESULT CALLBACK watch(int code, WPARAM w, LPARAM l) {
    if (code == HCBT_CREATEWND && !hooked) {
        CBT_CREATEWNDW *made = (CBT_CREATEWNDW *)l;
        hooked = wanted = (HWND)w;
        if (made->lpcs->lpszClass == (LPCWSTR)MAKEINTATOM(0x8002)) beforeDialog = (WNDPROC)SetWindowLongPtrW((HWND)w, GWLP_WNDPROC, (LONG_PTR)aroundDialog);
        else before = (WNDPROC)SetWindowLongPtrW((HWND)w, GWLP_WNDPROC, (LONG_PTR)outer);
    }
    return CallNextHookEx(0, code, w, l);
}
static LRESULT CALLBACK layer(HWND window, UINT message, WPARAM w, LPARAM l, UINT_PTR id, DWORD_PTR data) {
    if (message == WM_APP) return DefSubclassProc(window, message, w, l) * 10 + (LRESULT)id;
    return DefSubclassProc(window, message, w, l);
}
static void version(const wchar_t *file) {
    DWORD ignored, size = GetFileVersionInfoSizeW(file, &ignored);
    std::vector<BYTE> room(size + 1);
    VS_FIXEDFILEINFO *fixed = 0;
    wchar_t *company = 0;
    UINT length = 0;
    if (!size || !GetFileVersionInfoW(file, 0, size, room.data())) { printf("%ls none %lu\n", file, GetLastError()); return; }
    VerQueryValueW(room.data(), L"\\", (void **)&fixed, &length);
    VerQueryValueW(room.data(), L"\\StringFileInfo\\040904B0\\CompanyName", (void **)&company, &length);
    printf("%ls %u.%u.%u %ls\n", file, HIWORD(fixed->dwFileVersionMS), LOWORD(fixed->dwFileVersionMS), HIWORD(fixed->dwFileVersionLS), company);
}
int main() {
    version(L"kernel32.dll");
    version(L"C:\\Windows\\missing-file.dll");
    HMODULE user = GetModuleHandleW(L"user32.dll");
    HRSRC found = FindResourceW(user, MAKEINTRESOURCEW(1), (LPCWSTR)RT_VERSION);
    printf("resource %d %d\n", found != 0, SizeofResource(user, found) > 200 && LockResource(LoadResource(user, found)) != 0);
    WNDCLASSW kind = {};
    kind.lpfnWndProc = inner; kind.lpszClassName = L"TeaTable"; kind.hInstance = GetModuleHandleW(0);
    RegisterClassW(&kind);
    HHOOK hook = SetWindowsHookExW(WH_CBT, watch, 0, GetCurrentThreadId());
    HWND top = CreateWindowExW(0, L"TeaTable", L"Tea", WS_OVERLAPPEDWINDOW, 0, 0, 200, 100, 0, 0, kind.hInstance, 0);
    printf("hook %d steps %d\n", hooked == top, steps);
    HWND cup = CreateWindowExW(0, L"BUTTON", L"Cup", WS_CHILD | WS_VISIBLE, 0, 0, 50, 20, top, (HMENU)7, kind.hInstance, 0), pot = CreateWindowExW(0, L"EDIT", L"Pot", WS_CHILD, 0, 0, 50, 20, top, (HMENU)8, kind.hInstance, 0);
    wchar_t name[40];
    GetClassNameW(top, name, 40);
    printf("tree %d %d %d %d %ls\n", GetWindow(top, GW_CHILD) == cup, GetWindow(cup, GW_HWNDNEXT) == pot, IsChild(top, pot), GetAncestor(cup, GA_ROOT) == top, name);
    SetWindowSubclass(top, layer, 1, 11); SetWindowSubclass(top, layer, 2, 22);
    DWORD_PTR kept = 0;
    BOOL known = GetWindowSubclass(top, layer, 2, &kept);
    LRESULT both = SendMessageW(top, WM_APP, 0, 0);
    RemoveWindowSubclass(top, layer, 2);
    LRESULT one = SendMessageW(top, WM_APP, 0, 0);
    RemoveWindowSubclass(top, layer, 1);
    printf("layers %d %d %d %d %d\n", known, (int)kept, (int)both, (int)one, (int)SendMessageW(top, WM_APP, 0, 0));
    hooked = 0;
    struct { DLGTEMPLATE head; WORD rest[8]; } form = {};
    form.head.style = WS_POPUP; form.head.cx = 100; form.head.cy = 50;
    INT_PTR answer = DialogBoxIndirectParamW(kind.hInstance, &form.head, 0, dialogProc, 0);
    printf("dialog %d steps %d\n", (int)answer, dialogSteps);
    UnhookWindowsHookEx(hook);
    DWORD size = GetSystemFirmwareTable('RSMB', 0, 0, 0), none = GetSystemFirmwareTable('ACPI', 'XXXX', 0, 0), error = GetLastError();
    std::vector<BYTE> table(size);
    GetSystemFirmwareTable('RSMB', 0, table.data(), size);
    int count = 0;
    for (size_t at = 8; at + 4 < size;) { count++; at += table[at + 1]; while (table[at] || table[at + 1]) at++; at += 2; }
    printf("board %d entries %d none %lu %lu\n", *(DWORD *)&table[4] == size - 8, count, none, error);
    DWORD room = 0;
    GetLogicalProcessorInformationEx(RelationProcessorCore, 0, &room);
    printf("cores %lu %lu\n", room / 8, GetLastError());
    DWORD id = GetCurrentProcessId();
    int links = 0;
    for (; id && links < 20; links++) {
        HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, id);
        PROCESS_BASIC_INFORMATION about = {};
        if (!process) break;
        NtQueryInformationProcess(process, ProcessBasicInformation, &about, sizeof about, 0);
        id = (DWORD)(ULONG_PTR)about.Reserved3;
        CloseHandle(process);
    }
    printf("parents end %d\n", links > 0 && links < 20);
    return 0;
}
