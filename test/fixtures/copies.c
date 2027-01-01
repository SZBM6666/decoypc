#include "guard.h"
typedef void *(__cdecl *copy)(void *, const void *, size_t); typedef void *(__cdecl *fill)(void *, int, size_t); typedef int (__cdecl *same)(const void *, const void *, size_t); typedef size_t (__cdecl *length)(const char *);
static unsigned char a[700], b[700];
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    HMODULE crt = LoadLibraryA("msvcrt.dll");
    copy cpy = (copy)GetProcAddress(crt, "memcpy"), mov = (copy)GetProcAddress(crt, "memmove"); fill set = (fill)GetProcAddress(crt, "memset"); same cmp = (same)GetProcAddress(crt, "memcmp"); length len = (length)GetProcAddress(crt, "strlen");
    unsigned seed = 7, bad = 0, tests = 0;
    for (int n = 0; n < 3000; n++) {
        seed = seed * 1103515245 + 12345; unsigned size = (seed >> 8) % 300; seed = seed * 1103515245 + 12345; unsigned from = (seed >> 8) % 390; seed = seed * 1103515245 + 12345; unsigned to = (seed >> 8) % 390;
        for (int i = 0; i < 700; i++) a[i] = b[i] = (unsigned char)(i * 7 + n);
        unsigned char kept[300]; for (unsigned i = 0; i < size; i++) kept[i] = a[from + i];
        if (mov(a + to, a + from, size) != a + to) bad++;
        for (unsigned i = 0; i < size; i++) b[to + i] = kept[i];
        for (int i = 0; i < 700; i++) if (a[i] != b[i]) { bad++; break; }
        if (set(a + to, n + 300, size) != a + to) bad++;
        for (unsigned i = 0; i < size; i++) b[to + i] = (unsigned char)(n + 300);
        for (int i = 0; i < 700; i++) if (a[i] != b[i]) { bad++; break; }
        if (cmp(a, b, 700) != 0) bad++;
        if (size) { b[from + size - 1] ^= 0x80; int d = cmp(a + from, b + from, size), w = a[from + size - 1] - b[from + size - 1]; if ((d < 0) != (w < 0) || !d) bad++; }
        for (int i = 0; i < 700; i++) a[i] = 0xff; a[to + size] = 0; if (len((char *)a + to) != size) bad++;
        cpy(b, a, 700); if (cmp(a, b, 700)) bad++;
        tests++;
    }
    say("tests %d bad %d\n", tests, bad);
    return 0;
}
