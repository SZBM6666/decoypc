#include "guard.h"
typedef LONG (NTAPI *reserve)(HANDLE, void **, ULONG_PTR, SIZE_T *, ULONG, ULONG);
typedef LPWSTR (WINAPI *brand)(LPCWSTR);
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    void *low = 0; SIZE_T size = 0x20000;
    LONG state = ((reserve)GetProcAddress(GetModuleHandleA("ntdll.dll"), "NtAllocateVirtualMemory"))((HANDLE)-1, &low, 1, &size, MEM_RESERVE | MEM_COMMIT, PAGE_READWRITE);
    say("low %d %d\n", (int)state, (ULONG_PTR)low != 0 && (ULONG_PTR)low + size <= 0x80000000u);
    HDC screen = GetDC(0); BITMAP shape = {0};
    GetObjectA(GetCurrentObject(screen, OBJ_BITMAP), sizeof shape, &shape);
    HDC copy = CreateCompatibleDC(screen); SelectObject(copy, CreateCompatibleBitmap(screen, shape.bmWidth, shape.bmHeight));
    BitBlt(copy, 0, 0, shape.bmWidth, shape.bmHeight, screen, 0, 0, SRCCOPY);
    say("screen %d %d\n", (int)shape.bmWidth, (int)shape.bmHeight);
    SetLastError(0); HGDIOBJ none = GetCurrentObject(0, OBJ_BITMAP);
    say("empty %d %d\n", none == 0, (int)GetLastError());
    LPWSTR name = ((brand)GetProcAddress(LoadLibraryA("winbrand.dll"), "BrandingFormatString"))(L"%WINDOWS_LONG%");
    say("brand %d\n", name && name[0] == 'W' && name[8] == '1');
    return 0;
}
