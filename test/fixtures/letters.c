#include "guard.h"
static int posted; static char heard[64];
static LRESULT CALLBACK answer(HWND window, UINT message, WPARAM w, LPARAM l) {
    if (message == WM_COPYDATA) { COPYDATASTRUCT *given = (void *)l; lstrcpynA(heard, given->lpData, sizeof heard); return given->dwData + given->cbData; }
    if (message == WM_APP) { posted = (int)w; PostQuitMessage(3); return 0; }
    return DefWindowProcA(window, message, w, l);
}
static HWND open_window(void) {
    WNDCLASSA kind = {0}; kind.lpfnWndProc = answer; kind.lpszClassName = "letters";
    RegisterClassA(&kind);
    return CreateWindowExA(0, "letters", "letters", 0, 0, 0, 10, 10, 0, 0, 0, 0);
}
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    HWND own = open_window();
    if (count > 1) {
        HWND first = 0; DWORD owner = 0;
        for (char *at = words[1]; *at; at++) first = (HWND)((ULONG_PTR)first * 10 + *at - '0');
        COPYDATASTRUCT letter = {100, 6, "hello"};
        int result = SendMessageA(first, WM_COPYDATA, (WPARAM)own, (LPARAM)&letter);
        GetWindowThreadProcessId(first, &owner);
        PostMessageA(first, WM_APP, result * 10 + (own != first) + (owner != GetCurrentProcessId()) * 2, 0);
        return 0;
    }
    char self[MAX_PATH], line[600]; GetModuleFileNameA(0, self, sizeof self);
    wsprintfA(line, "\"%s\" %u", self, (unsigned)(ULONG_PTR)own);
    STARTUPINFOA start = {sizeof start}; PROCESS_INFORMATION made;
    CreateProcessA(0, line, 0, 0, 0, 0, 0, 0, &start, &made);
    MSG message;
    while (MsgWaitForMultipleObjects(1, &made.hProcess, 0, 5000, QS_ALLINPUT) == WAIT_OBJECT_0 + 1 && !posted)
        while (PeekMessageA(&message, 0, 0, 0, PM_REMOVE)) DispatchMessageA(&message);
    while (!posted && GetMessageA(&message, 0, 0, 0) > 0) DispatchMessageA(&message);
    HWND second = CreateWindowExA(0, "letters", "", 0, 0, 0, 10, 10, 0, 0, 0, 0), third = CreateWindowExA(0, "letters", "", 0, 0, 0, 10, 10, 0, 0, 0, 0);
    DestroyWindow(second); second = CreateWindowExA(0, "letters", "", 0, 0, 0, 10, 10, 0, 0, 0, 0);
    say("heard %s %d windows %d\n", heard, posted, own != second && second != third && own != third);
    return 0;
}
