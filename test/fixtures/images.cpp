#include <windows.h>
#pragma comment(lib, "ntdll.lib")
#include <winternl.h>
#include <stdio.h>
#include <wctype.h>

template <class T> static T find(const char *name) { return (T)GetProcAddress(GetModuleHandleA("ntdll.dll"), name); }

int main() {
    BYTE *own = (BYTE *)GetModuleHandleA(0); ULONG size = 0;
    auto directory = find<void *(NTAPI *)(void *, BOOLEAN, USHORT, ULONG *)>("RtlImageDirectoryEntryToData");
    auto section = find<IMAGE_SECTION_HEADER *(NTAPI *)(void *, void *, ULONG)>("RtlImageRvaToSection");
    auto head = (IMAGE_NT_HEADERS *)(own + *(LONG *)(own + 60));
    auto imports = (IMAGE_IMPORT_DESCRIPTOR *)directory(own, TRUE, IMAGE_DIRECTORY_ENTRY_IMPORT, &size);
    printf("imports %d size %d",  (BYTE *)imports == own + head->OptionalHeader.DataDirectory[1].VirtualAddress, size == head->OptionalHeader.DataDirectory[1].Size);
    printf(" exports %d\n", directory(own, TRUE, IMAGE_DIRECTORY_ENTRY_EXPORT, &size) != 0);
    printf("section %.5s %d\n", (char *)section(head, own, head->OptionalHeader.AddressOfEntryPoint)->Name, section(head, own, 0x7000000) == 0);
    UNICODE_STRING from, to; wchar_t room[4] = L"zzz";
    RtlInitUnicodeString(&from, L"teapot");
    to.Buffer = room; to.Length = 0; to.MaximumLength = 6;
    find<void (NTAPI *)(UNICODE_STRING *, const UNICODE_STRING *)>("RtlCopyUnicodeString")(&to, &from);
    printf("copied %d %.3ls\n", to.Length, room);
    printf("kinds %d %d %d\n", iswctype(L'7', wctype("digit")) != 0, iswctype(L'x', wctype("digit")) != 0, wctype("teapot") != 0);
#ifndef _WIN64
    printf("divided %lld rest %lld\n", find<long long (NTAPI *)(long long, long long)>("_alldiv")(-1000000000007LL, 1000), find<long long (NTAPI *)(long long, long long)>("_allrem")(-1000000000007LL, 1000));
#endif
    OBJECT_ATTRIBUTES wanted; HANDLE known = 0; UNICODE_STRING name;
    RtlInitUnicodeString(&name, L"\\KnownDlls\\version.dll");
    InitializeObjectAttributes(&wanted, &name, 0, 0, 0);
    if (!find<NTSTATUS (NTAPI *)(HANDLE *, ACCESS_MASK, OBJECT_ATTRIBUTES *)>("NtOpenSection")(&known, SECTION_MAP_READ, &wanted)) find<NTSTATUS (NTAPI *)(HANDLE)>("NtMakeTemporaryObject")(known);
    return 0;
}
