#include "guard.h"
#include <nmmintrin.h>
static unsigned char deep[16], thin[16];
static unsigned next = 7;
static unsigned roll(unsigned most) { next = next * 1103515245 + 12345; return (next >> 16) % most; }
static int slow(int needle, int text) {
    for (int at = 0; at < 16; at++) { int good = 1; for (int i = 0; i < needle && at + i < 16; i++) if (at + i >= text || thin[i] != deep[at + i]) good = 0; if (good) return at; }
    return 16;
}
__attribute__((target("sse4.2"))) static int quick(int needle, int text) { return _mm_cmpestri(_mm_loadu_si128((void *)thin), needle, _mm_loadu_si128((void *)deep), text, _SIDD_CMP_EQUAL_ORDERED); }
__attribute__((target("sse4.2"))) static int wide(int needle, int text) { return _mm_cmpestri(_mm_loadu_si128((void *)thin), needle, _mm_loadu_si128((void *)deep), text, _SIDD_UWORD_OPS | _SIDD_CMP_EQUAL_ORDERED); }
static int slow_wide(int needle, int text) {
    unsigned short *a = (void *)thin, *b = (void *)deep;
    for (int at = 0; at < 8; at++) { int good = 1; for (int i = 0; i < needle && at + i < 8; i++) if (at + i >= text || a[i] != b[at + i]) good = 0; if (good) return at; }
    return 8;
}
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    int wrong = 0, late = 0;
    for (int round = 0; round < 2000; round++) {
        for (int i = 0; i < 16; i++) { deep[i] = 'a' + roll(2); thin[i] = 'a' + roll(2); }
        if (round & 1) for (int i = 0; i < 16; i += 2) deep[i + 1] = thin[i + 1] = 0;
        int needle = roll(17), text = round & 2 ? 16 : roll(17), found = quick(needle, text);
        wrong += found != slow(needle, text); late += found < 16 && found + needle > 16;
        needle = roll(9); text = round & 2 ? 8 : roll(9); wrong += wide(needle, text) != slow_wide(needle, text);
    }
    say("wrong %d late %d\n", wrong, late > 50);
    return 0;
}
