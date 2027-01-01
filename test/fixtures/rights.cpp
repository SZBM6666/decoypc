#include <windows.h>
#include <shlobj.h>
#include <stdio.h>

int main() {
    if (!IsUserAnAdmin()) { puts("no rights, stopping"); return 1; }
    HKEY key;
    LSTATUS status = RegCreateKeyExA(HKEY_LOCAL_MACHINE, "Software\\Teapot", 0, 0, 0, KEY_WRITE, 0, &key, 0);
    printf("installing %ld\n", status);
    return 0;
}
