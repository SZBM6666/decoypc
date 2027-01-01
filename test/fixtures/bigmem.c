#include "guard.h"
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    for (int turn = 0; turn < 3; turn++) {
        SIZE_T size = 0x1e4c0000 + turn * 0x2a00000;
        char *at = VirtualAlloc(0, size, MEM_RESERVE, PAGE_NOACCESS);
        char *same = VirtualAlloc(at, size, MEM_COMMIT, PAGE_READWRITE);
        if (!at || same != at) { say("no %d\n", turn); return 2; }
        for (SIZE_T n = 0; n < size; n += 4096) at[n] = 0;
        at[size - 1] = 7; at[0] = 5; at[0x3000001] = 1;
        MEMORY_BASIC_INFORMATION info;
        VirtualQuery(at + 5, &info, sizeof info);
        say("turn %d %d %d %x %d\n", turn, at[0], at[size - 1], (unsigned)info.State, VirtualFree(at, 0, MEM_RELEASE));
    }
    char *small = VirtualAlloc(0, 0x3000000, MEM_RESERVE, PAGE_NOACCESS), *part = VirtualAlloc(small + 0x2000000, 0x2000, MEM_COMMIT, PAGE_READWRITE);
    part[5] = 9;
    char *next = VirtualAlloc(0, 0x10000, MEM_RESERVE | MEM_COMMIT, PAGE_READWRITE);
    next[1] = 3;
    say("small %d %d %d\n", part == small + 0x2000000, part[5], next < small || next >= small + 0x3000000);
    return 0;
}
