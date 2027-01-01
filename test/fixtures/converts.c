#include "guard.h"
static unsigned total = 2166136261u;
static void add(const void *at, int count) { for (int i = 0; i < count; i++) total = (total ^ ((const unsigned char *)at)[i]) * 16777619u; }
static unsigned seed = 7;
static unsigned pick(unsigned n) { seed = seed * 1664525 + 1013904223; return (seed >> 8) % n; }
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    static const UINT pages[] = {0, 1, 3, 1252, 65001, 1250};
    for (int i = 0; i < 20000; i++) {
        char narrow[24], small[40]; WCHAR wide[24], big[40]; UINT page = pages[pick(6)]; int size = 1 + pick(12), room = pick(3) ? 40 : pick(14), odd = pick(4) == 0; BOOL used = 7;
        for (int k = 0; k < 24; k++) { narrow[k] = 1 + pick(126); wide[k] = 1 + pick(126); }
        if (odd) { int k = pick(size); narrow[k] = pick(2) ? 0 : 0xe9; wide[k] = pick(2) ? 0 : 0xe9; }
        narrow[23] = 0; wide[23] = 0; memset(small, 0x55, sizeof small); memset(big, 0x55, sizeof big);
        if (pick(20) == 0) size = -1;
        SetLastError(5);
        int a = MultiByteToWideChar(page, 0, narrow, size, big, room), b = GetLastError();
        SetLastError(5);
        int c = WideCharToMultiByte(page, 0, wide, size, small, room, 0, page != 65001 && pick(5) == 0 ? &used : 0), d = GetLastError();
        add(&a, 4); add(&b, 4); add(&c, 4); add(&d, 4); add(&used, 4); add(big, sizeof big); add(small, sizeof small);
    }
    char text[16] = "in place"; MultiByteToWideChar(0, 0, text, 7, (WCHAR *)text, 8); add(text, 14);
    say("total %x %d\n", total, text[12]);
    return 0;
}
