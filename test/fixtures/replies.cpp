#include <windows.h>
#include <wincrypt.h>
#include <winternl.h>
#include <shlwapi.h>
#include <stdio.h>
#pragma comment(lib, "shlwapi.lib")
#pragma comment(lib, "ntdll.lib")
#pragma comment(lib, "lz32.lib")

extern "C" NTSTATUS NTAPI NtOpenDirectoryObject(PHANDLE, ACCESS_MASK, POBJECT_ATTRIBUTES);
extern "C" INT WINAPI LZOpenFileA(LPSTR, LPOFSTRUCT, WORD);
extern "C" LONG WINAPI LZCopy(INT, INT);
extern "C" void WINAPI LZClose(INT);

typedef BOOL(WINAPI *GetVersionCall)(OSVERSIONINFOEXA *);
typedef void(NTAPI *RealVersionCall)(OSVERSIONINFOEXW *);

static NTSTATUS openFolder(const wchar_t *name) {
    UNICODE_STRING text; OBJECT_ATTRIBUTES about; HANDLE handle = 0;
    RtlInitUnicodeString(&text, name);
    InitializeObjectAttributes(&about, &text, OBJ_CASE_INSENSITIVE, 0, 0);
    NTSTATUS status = NtOpenDirectoryObject(&handle, 1, &about);
    if (handle) CloseHandle(handle);
    return status;
}

static void store(const char *path, const void *data, DWORD size) {
    DWORD done;
    HANDLE file = CreateFileA(path, GENERIC_WRITE, 0, 0, CREATE_ALWAYS, 0, 0);
    WriteFile(file, data, size, &done, 0);
    CloseHandle(file);
}

int main() {
    OSVERSIONINFOEXA told = {sizeof told}; OSVERSIONINFOEXW real = {sizeof real};
    ((GetVersionCall)GetProcAddress(GetModuleHandleA("kernel32"), "GetVersionExA"))(&told);
    ((RealVersionCall)GetProcAddress(GetModuleHandleA("ntdll"), "RtlGetVersion"))(&real);
    printf("told %lu.%lu real %lu.%lu\n", told.dwMajorVersion, told.dwMinorVersion, real.dwMajorVersion, real.dwMinorVersion);

    BYTE bytes[32]; DWORD size = sizeof bytes;
    BOOL good = CryptStringToBinaryA("aGVs\r\nbG8=", 0, CRYPT_STRING_BASE64, bytes, &size, 0, 0);
    printf("base64 %d %lu %.5s", good, size, bytes);
    size = sizeof bytes;
    good = CryptStringToBinaryA("aGV*bG8=", 0, CRYPT_STRING_BASE64, bytes, &size, 0, 0);
    printf(" bad %d %lu\n", good, GetLastError());

    HANDLE folder = CreateFileA("C:\\Windows", GENERIC_READ, 7, 0, OPEN_EXISTING, 0, 0);
    printf("folder %d %lu", folder == INVALID_HANDLE_VALUE, GetLastError());
    folder = CreateFileA("C:\\Windows", GENERIC_READ, 7, 0, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, 0);
    printf(" backup %d\n", folder != INVALID_HANDLE_VALUE);

    printf("objects %lx %lx %lx\n", openFolder(L"\\BaseNamedObjects"), openFolder(L"\\Driver"), openFolder(L"\\Teapots"));

    int octal = 0, hex = 0; char word[4] = "zz";
    int count = sscanf_s("077 0x1F teapot", "%o %i %3s", &octal, &hex, word, (unsigned)sizeof word);
    printf("scan %d %d %d %s\n", count, octal, hex, word);

    char path[MAX_PATH] = "C:\\one\\..\\two";
    PathAppendA(path, "..\\three.txt");
    char root[MAX_PATH] = "C:\\one\\two", icon[MAX_PATH] = "C:\\a,b.dll,7";
    BOOL rooted = PathStripToRootA(root);
    int number = PathParseIconLocationA(icon);
    printf("paths %s %d %s %d %s\n", path, rooted, root, number, icon);

    const BYTE packed[] = {'S','Z','D','D',0x88,0xf0,0x27,0x33,'A',0,11,0,0,0,0x3f,'t','e','a','p','o','t',0xf0,0xf2};
    store("packed.tx_", packed, sizeof packed);
    int from = LZOpenFileA((LPSTR)"packed.tx_", 0, OF_READ), to = LZOpenFileA((LPSTR)"plain.txt", 0, OF_CREATE);
    LONG copied = LZCopy(from, to);
    LZClose(from); LZClose(to);
    char text[16] = {}; DWORD got = 0;
    HANDLE plain = CreateFileA("plain.txt", GENERIC_READ, 0, 0, OPEN_EXISTING, 0, 0);
    ReadFile(plain, text, 15, &got, 0);
    printf("unpacked %ld %lu %s\n", copied, got, text);
    return 0;
}
