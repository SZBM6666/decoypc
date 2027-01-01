#include <windows.h>
#include <intrin.h>
#ifndef _WIN64
#pragma comment(linker, "/SAFESEH:NO")
#endif
#pragma comment(linker, "/ENTRY:start /SUBSYSTEM:CONSOLE")
#pragma comment(lib, "kernel32.lib")

static ULONG_PTR peb, first, second, back;
typedef int(WINAPI *Shape)(int, int, int);
typedef BOOL(WINAPI *Compare)(const RECT *, const RECT *);

static void say(const char *format, int a, int b, int c) {
    char line[200];
    DWORD done;
    int size = wsprintfA(line, format, a, b, c);
    WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), line, size, &done, 0);
}
static const char *moduleName(ULONG_PTR inside) {
    ULONG_PTR at = inside & ~(ULONG_PTR)0xffff;
    while (*(WORD *)at != IMAGE_DOS_SIGNATURE) at -= 0x10000;
    IMAGE_NT_HEADERS *head = (IMAGE_NT_HEADERS *)(at + ((IMAGE_DOS_HEADER *)at)->e_lfanew);
    return (const char *)(at + ((IMAGE_EXPORT_DIRECTORY *)(at + head->OptionalHeader.DataDirectory[0].VirtualAddress))->Name);
}
#ifndef _WIN64
static int ticks, caught;
__declspec(naked) static void faulty() {
    __asm {
        push ebp
        push offset landing
        push dword ptr fs:[0]
        mov fs:[0], esp
        xor eax, eax
        mov eax, [eax]
        int 3
    landing:
        mov esp, fs:[0]
        mov esp, [esp]
        pop dword ptr fs:[0]
        add esp, 4
        pop ebp
        mov caught, 1
        ret
    }
}
static void older() { __asm { __asm int 2ah __asm mov ticks, eax } }
#endif
static void go() {
    HMODULE kernel = GetModuleHandleA("kernel32.dll");
    say("entry %d %d back %d\n", peb != 0 && *(void **)(peb + 2 * sizeof(void *)) == GetModuleHandleA(0), first == second && first != 0, !lstrcmpiA(moduleName(back), "kernel32.dll"));
    BYTE *real = (BYTE *)GetProcAddress(kernel, "MulDiv");
    BYTE *copy = (BYTE *)VirtualAlloc(0, 64, MEM_COMMIT, PAGE_EXECUTE_READWRITE);
    BYTE *whole = (BYTE *)GetProcAddress(GetModuleHandleA("user32.dll"), "EqualRect");
    const int size = sizeof(void *) == 8 ? 15 : 8;
    for (int i = 0; i < size; i++) copy[i] = whole[i];
#ifdef _WIN64
    copy[size] = 0xff; copy[size + 1] = 0x25; *(int *)(copy + size + 2) = 0;
    *(ULONG_PTR *)(copy + size + 6) = (ULONG_PTR)whole + size;
#else
    copy[size] = 0xe9; *(DWORD *)(copy + size + 1) = (DWORD)(whole + size) - (DWORD)(copy + size + 5);
#endif
    RECT one = {1, 2, 3, 4}, other = {1, 2, 3, 5};
    say("whole %d %d\n", ((Compare)copy)(&one, &one), ((Compare)copy)(&one, &other), 0);
#ifdef _WIN64
    for (int i = 0; i < 3; i++) copy[i] = real[i];
    *(int *)(copy + 3) = 1;
    *(ULONG_PTR *)(copy + 8) = *(ULONG_PTR *)(real + 7 + *(int *)(real + 3));
    say("start %x borrowed %d\n", real[0], ((Shape)copy)(6, 7, 2), 0);
#else
    for (int i = 0; i < 5; i++) copy[i] = real[i];
    copy[5] = 0xe9;
    *(DWORD *)(copy + 6) = (DWORD)(real + 5) - (DWORD)(copy + 10);
    say("start %x borrowed %d\n", real[0], ((Shape)copy)(6, 7, 2), 0);
    faulty();
    older();
    say("caught %d ticks %d\n", caught, ticks > 1000, 0);
#endif
    ExitProcess(0);
}
#ifdef _WIN64
extern "C" void start(ULONG_PTR a, ULONG_PTR b, ULONG_PTR c, ULONG_PTR d) { peb = a == c ? a : 0; first = b; second = d; back = (ULONG_PTR)_ReturnAddress(); go(); }
#else
extern "C" __declspec(naked) void start() {
    __asm {
        mov peb, ebx
        mov first, ecx
        mov second, edi
        mov eax, [esp]
        mov back, eax
        jmp go
    }
}
#endif
