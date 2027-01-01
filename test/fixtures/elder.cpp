#include <windows.h>
#include <stdio.h>
#pragma warning(disable : 4996)
#ifdef _WIN64
#pragma comment(linker, "/SUBSYSTEM:CONSOLE,5.02")
#else
#pragma comment(linker, "/SUBSYSTEM:CONSOLE,5.01")
#endif

int main() {
    OSVERSIONINFOEXA found = { sizeof found }; BOOL inside = 0; char name[64] = ""; DWORD size = sizeof name;
    GetVersionExA((OSVERSIONINFOA *)&found);
    if (found.dwMajorVersion != 6 || found.dwMinorVersion != 1) { puts("only for Windows 7"); return 1; }
    IsWow64Process(GetCurrentProcess(), &inside);
    RegGetValueA(HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", "ProductName", RRF_RT_REG_SZ, 0, name, &size);
    printf("build %lu %s %d, %s, inside %d, plain %lx\n", found.dwBuildNumber, found.szCSDVersion, found.wServicePackMajor, name, inside, GetVersion());
    return 0;
}
