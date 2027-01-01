#include "guard.h"
static volatile unsigned cell, other;
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    unsigned sum = 0;
    cell = 0;
    while (cell != 0x0b287ab2) cell++;
    say("a %u\n", cell);
    volatile int i = 0, j = 0, k = 5;
    for (i = 0; i < 400000000; i++) { SetLastError(3); if (i < 0x5ffe5) k += 2; if (i > 123002671 && k == 7) j = 9; GetLastError(); }
    say("b %d %d %d\n", i, j, k);
    volatile long long total = 0;
    for (volatile unsigned n = 300000000; n > 3; n -= 3) total += 7;
    say("c %d\n", (int)(total - 699999000));
    for (volatile int n = -200000000; n <= 200000000; n += 2) other -= 5;
    say("d %u\n", other);
    volatile unsigned mixed = 1;
    for (volatile unsigned n = 0; n < 3000000; n++) { mixed = mixed * 5 + n; sum ^= mixed; }
    say("e %u %u\n", mixed, sum);
    return 0;
}
