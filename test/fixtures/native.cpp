#include <windows.h>
#include <winternl.h>
#include <stdio.h>
#pragma comment(lib, "ntdll.lib")

template <class T> static T find(const char *name) { return (T)GetProcAddress(GetModuleHandleA("ntdll.dll"), name); }
typedef NTSTATUS (NTAPI *Ask)(HANDLE, IO_STATUS_BLOCK *, void *, ULONG, int);

static OBJECT_ATTRIBUTES named(const wchar_t *path) {
    static UNICODE_STRING text; OBJECT_ATTRIBUTES out;
    RtlInitUnicodeString(&text, path);
    InitializeObjectAttributes(&out, &text, OBJ_CASE_INSENSITIVE, 0, 0);
    return out;
}

int main() {
    Ask ask = find<Ask>("NtQueryInformationFile"), set = find<Ask>("NtSetInformationFile"), volume = find<Ask>("NtQueryVolumeInformationFile");
    HANDLE file = 0, folder = 0; IO_STATUS_BLOCK done; OBJECT_ATTRIBUTES what = named(L"\\??\\C:\\Users\\demo\\Documents\\tea");
    long code = NtCreateFile(&folder, FILE_LIST_DIRECTORY | SYNCHRONIZE, &what, &done, 0, 0, 7, FILE_CREATE, FILE_DIRECTORY_FILE | FILE_SYNCHRONOUS_IO_NONALERT, 0, 0);
    printf("folder %lx %d", code, (int)done.Information);
    code = NtCreateFile(&file, GENERIC_WRITE, &what, &done, 0, 0, 7, FILE_OPEN, FILE_NON_DIRECTORY_FILE, 0, 0);
    printf(" as file %lx\n", code);
    what = named(L"\\??\\C:\\Users\\demo\\Documents\\tea\\cup.txt");
    code = NtOpenFile(&file, GENERIC_READ, &what, &done, 7, 0); printf("missing %lx", code);
    code = NtCreateFile(&file, GENERIC_READ | GENERIC_WRITE | DELETE | SYNCHRONIZE, &what, &done, 0, FILE_ATTRIBUTE_NORMAL, 0, FILE_OPEN_IF, FILE_SYNCHRONOUS_IO_NONALERT, 0, 0);
    printf(" made %lx %d\n", code, (int)done.Information);
    DWORD count; WriteFile(file, "green tea", 9, &count, 0);
    BYTE room[256] = {}; long long size[3];
    code = ask(file, &done, size, sizeof size, 5); printf("size %lx %lld %d", code, size[1], (int)done.Information);
    code = ask(file, &done, size, 8, 5); printf(" small %lx", code);
    code = ask(file, &done, room, sizeof room, 9); printf(" name %lx %lu %.*ls\n", code, *(ULONG *)room, (int)(*(ULONG *)room / 2), (wchar_t *)(room + 4));
    struct { BOOLEAN replace; HANDLE root; ULONG length; wchar_t name[32]; } rename = {};
    wcscpy_s(rename.name, L"\\??\\C:\\Users\\demo\\pot.txt"); rename.length = 2 * (ULONG)wcslen(rename.name);
    code = set(file, &done, &rename, sizeof rename, 10); printf("moved %lx", code);
    size[0] = 5; code = set(file, &done, size, 8, 20); printf(" cut %lx", code);
    CloseHandle(file);
    HANDLE again = CreateFileA("C:\\Users\\demo\\pot.txt", GENERIC_READ, 0, 0, OPEN_EXISTING, FILE_FLAG_DELETE_ON_CLOSE, 0);
    printf(" now %lu", GetFileSize(again, 0)); CloseHandle(again);
    DWORD left = GetFileAttributesA("C:\\Users\\demo\\pot.txt"); printf(" gone %d\n", left == INVALID_FILE_ATTRIBUTES);
    code = volume(folder, &done, room, sizeof room, 5); printf("volume %lx %.*ls", code, (int)(*(ULONG *)(room + 8) / 2), (wchar_t *)(room + 12));
    code = volume(folder, &done, size, sizeof size, 3); printf(" %lx cluster %lu\n", code, ((ULONG *)size)[4] * ((ULONG *)size)[5]);
    CreateFileA("C:\\Users\\demo\\nowhere\\a.txt", GENERIC_READ, 0, 0, OPEN_EXISTING, 0, 0); printf("no folder %lu", GetLastError());
    CreateFileA("C:\\Users\\demo\\nothing.txt", GENERIC_READ, 0, 0, OPEN_EXISTING, 0, 0); printf(" no file %lu\n", GetLastError());
    return 0;
}
