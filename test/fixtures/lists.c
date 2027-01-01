#include "guard.h"
#include <shlwapi.h>
typedef LSTATUS (WINAPI *keys)(HKEY, DWORD, char *, DWORD *);
typedef LSTATUS (WINAPI *values)(HKEY, const char *, const char *, DWORD *, void *, DWORD *);
typedef DWORD (WINAPI *users)(LPCWSTR, DWORD, DWORD, BYTE **, DWORD, DWORD *, DWORD *, DWORD *);
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    HKEY key = 0; HMODULE shell = LoadLibraryA("shlwapi.dll"); char name[256]; DWORD size, n = 0, same = 0;
    RegOpenKeyExA(HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall", 0, KEY_READ, &key);
    for (; n < 500; n++) {
        char other[256]; size = sizeof name; if (((keys)GetProcAddress(shell, "SHEnumKeyExA"))(key, n, name, &size)) break;
        size = sizeof other; RegEnumKeyExA(key, n, other, &size, 0, 0, 0, 0); same += !strcmp(name, other);
    }
    say("keys %d %d\n", n > 0 && n < 500, n == same);
    values get = (values)GetProcAddress(shell, "SHGetValueA"); DWORD type = 0;
    size = sizeof name; int gone = get(HKEY_LOCAL_MACHINE, "SOFTWARE\\Mozilla\\Mozilla Firefox", "CurrentVersion", &type, name, &size);
    size = sizeof name; int here = get(HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", "ProductName", &type, name, &size);
    say("values %d %d %s\n", gone, here, name);
    BYTE *list = (BYTE *)1; DWORD read = 7, total = 7;
    int state = ((users)GetProcAddress(LoadLibraryA("netapi32.dll"), "NetUserEnum"))(0, 0, 0, &list, -1, &read, &total, 0);
    say("users %d %d %d\n", state, (int)read, list == 0);
    return 0;
}
