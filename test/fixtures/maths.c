#include "guard.h"
typedef wchar_t *(__cdecl *part)(wchar_t *, const wchar_t *);
static volatile double one = 1, zero = 0;
static DWORD control;
static DWORD WINAPI other(void *given) { unsigned short word = 0; __asm__ volatile("fnstcw %0" : "=m"(word)); unsigned vector = 0; __asm__ volatile("stmxcsr %0" : "=m"(vector)); control = word | vector << 16; return 0; }
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    other(0); DWORD first = control; HANDLE thread = CreateThread(0, 0, other, 0, 0, 0); WaitForSingleObject(thread, 1000);
    volatile long double sum = (long double)one / zero; volatile double less = one / 3;
    say("state %x %x\nmaths %d %d\n", (int)first, (int)control, sum > 1e300, (int)(less * 3000));
    part cut = (part)GetProcAddress(LoadLibraryA("msvcrt.dll"), "wcstok");
    wchar_t text[] = L"red,green;blue"; wchar_t *a = cut(text, L",;"), *b = cut(0, L",;"), *c = cut(0, L",;"), *d = cut(0, L",;");
    say("words %d %d %d %d\n", a && a[0] == 'r', b && b[0] == 'g', c && c[0] == 'b', d == 0);
    return 0;
}
