#include "guard.h"
static WNDPROC before; static int seen;
static LRESULT CALLBACK watch(HWND window, UINT message, WPARAM w, LPARAM l) { seen++; return CallWindowProcA(before, window, message, w, l); }
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    char text[64] = "";
    HWND edit = CreateWindowExA(0, "EDIT", "C:\\Program Files\\Tool", WS_CHILD, 0, 0, 10, 10, GetDesktopWindow(), 0, 0, 0);
    before = (WNDPROC)SetWindowLongPtrA(edit, GWLP_WNDPROC, (LONG_PTR)watch);
    int size = SendMessageA(edit, WM_GETTEXT, sizeof text, (LPARAM)text);
    say("edit %d %s\n", size, text);
    SendMessageA(edit, WM_SETTEXT, 0, (LPARAM)"D:\\Other");
    say("edit %d ", (int)CallWindowProcA(before, edit, WM_GETTEXTLENGTH, 0, 0));
    text[0] = 0; CallWindowProcA(before, edit, WM_GETTEXT, 4, (LPARAM)text); say("%s\n", text);
    HWND check = CreateWindowExA(0, "BUTTON", "box", WS_CHILD | BS_CHECKBOX, 0, 0, 10, 10, GetDesktopWindow(), 0, 0, 0);
    SendMessageA(check, BM_SETCHECK, BST_CHECKED, 0);
    say("check %d\n", (int)SendMessageA(check, BM_GETCHECK, 0, 0));
    HWND list = CreateWindowExA(0, "COMBOBOX", "", WS_CHILD, 0, 0, 10, 10, GetDesktopWindow(), 0, 0, 0);
    SendMessageA(list, CB_ADDSTRING, 0, (LPARAM)"one"); SendMessageA(list, CB_ADDSTRING, 0, (LPARAM)"three"); SendMessageA(list, CB_INSERTSTRING, 1, (LPARAM)"two");
    int none = SendMessageA(list, CB_GETCURSEL, 0, 0) == CB_ERR; SendMessageA(list, CB_SETCURSEL, 1, 0); SendMessageA(list, CB_GETLBTEXT, 1, (LPARAM)text);
    say("list %d %d %d %s\n", (int)SendMessageA(list, CB_GETCOUNT, 0, 0), none, (int)SendMessageA(list, CB_GETCURSEL, 0, 0), text);
    return 0;
}
