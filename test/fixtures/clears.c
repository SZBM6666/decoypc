#include "guard.h"
static unsigned sum(const unsigned char *at, size_t count) { unsigned h = 2166136261u; for (size_t i = 0; i < count; i++) h = (h ^ at[i]) * 16777619u; return h; }
static LONG CALLBACK mend(EXCEPTION_POINTERS *why) {
    DWORD old;
    if (why->ExceptionRecord->ExceptionCode != EXCEPTION_ACCESS_VIOLATION) return EXCEPTION_CONTINUE_SEARCH;
    say("fault %d\n", (int)(why->ExceptionRecord->ExceptionInformation[1] & 0xffff));
    VirtualProtect((void *)(why->ExceptionRecord->ExceptionInformation[1] & ~(ULONG_PTR)4095), 4096, PAGE_READWRITE, &old);
    return EXCEPTION_CONTINUE_EXECUTION;
}
static volatile size_t limit; 
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    size_t size = 1500000; DWORD old;
    unsigned char *a = VirtualAlloc(0, size * 2 + 64, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    volatile unsigned char *b = a; volatile unsigned *w; volatile size_t i;
    for (i = 0; i < size; i++) b[i] = 0x28;
    say("bytes %x %d %d\n", sum(a, size + 64), a[size - 1], a[size]);
    for (volatile unsigned char *p = b; p < b + size - 5; p++) *p = 0x31;
    say("pointer %x\n", sum(a, size + 64));
    w = (volatile unsigned *)a;
    for (i = 0; i < size / 4; i++) w[i] = 0x11223344;
    say("words %x\n", sum(a, size + 64));
    for (i = 0; i < size; i++) { b[i] = 7; b[i + size] = 9; }
    say("two %x\n", sum(a, size * 2 + 64));
    for (i = 0; i < size; i++) { b[i] = 1; b[i + 30000] = 2; }
    say("overlap %x\n", sum(a, size * 2 + 64));
    volatile size_t *end = (volatile size_t *)(a + 800000); *end = 1200000;
    for (i = 0; i < *end; i++) b[i] = 0;
    say("own limit %d %x\n", (int)i, sum(a, size));
    for (i = 0; i < 100000; i++) b[i] = (unsigned char)i;
    say("counted %x\n", sum(a, size));
    AddVectoredExceptionHandler(1, mend);
    VirtualProtect(a + 0x100000, 4096, PAGE_NOACCESS, &old);
    for (i = 0; i < size; i++) b[i] = 0x5a;
    say("shut %x\n", sum(a, size + 64));
    return 0;
}
