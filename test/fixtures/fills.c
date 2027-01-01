#include "guard.h"
static void fill(void *to, unsigned value, size_t count, int size) {
    if (size == 4) __asm__ volatile("rep stosl" : "+D"(to), "+c"(count) : "a"(value) : "memory");
    else if (size == 2) __asm__ volatile("rep stosw" : "+D"(to), "+c"(count) : "a"(value) : "memory");
    else __asm__ volatile("rep stosb" : "+D"(to), "+c"(count) : "a"(value) : "memory");
}
static void *copy(void *to, const void *from, size_t count) { void *end = to; __asm__ volatile("rep movsb" : "+D"(end), "+S"(from), "+c"(count) : : "memory"); return end; }
static unsigned sum(const unsigned char *at, size_t count) { unsigned h = 2166136261u; for (size_t i = 0; i < count; i++) h = (h ^ at[i]) * 16777619u; return h; }
static LONG CALLBACK mend(EXCEPTION_POINTERS *why) {
    DWORD old;
    if (why->ExceptionRecord->ExceptionCode != EXCEPTION_ACCESS_VIOLATION) return EXCEPTION_CONTINUE_SEARCH;
    say("fault %d\n", (int)(why->ExceptionRecord->ExceptionInformation[1] & 0xffff));
    VirtualProtect((void *)(why->ExceptionRecord->ExceptionInformation[1] & ~(ULONG_PTR)4095), 4096, PAGE_READWRITE, &old);
    return EXCEPTION_CONTINUE_EXECUTION;
}
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    size_t size = 3000000; DWORD old;
    unsigned char *a = VirtualAlloc(0, size + 64, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE), *b = VirtualAlloc(0, size + 64, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    fill(a + 4, 0x11223344, size / 4, 4);
    say("four %x %d %d\n", sum(a, size + 64), a[3], a[size + 4]);
    fill(a + 1, 0xabcd, size / 2, 2);
    say("two %x\n", sum(a, size + 64));
    for (int i = 0; i < 5000; i++) a[i * 599] = i;
    void *end = copy(b + 7, a, size);
    say("copy %x %d\n", sum(b, size + 64), end == b + 7 + size);
    copy(b, b + 9, size);
    say("down %x\n", sum(b, size + 64));
    for (int i = 0; i < 13; i++) b[i] = i * 17 + 1;
    copy(b + 13, b, size);
    say("repeat %x\n", sum(b, size + 64));
    AddVectoredExceptionHandler(1, mend);
    VirtualProtect(a + 0x200000, 4096, PAGE_NOACCESS, &old);
    fill(a, 0x5a, size, 1);
    say("one %x\n", sum(a, size + 64));
    for (int i = 0; i < 20; i++) fill(a, i, size, 1);
    say("last %d %d\n", a[0], a[size - 1]);
    return 0;
}
