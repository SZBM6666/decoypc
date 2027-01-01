#include <windows.h>
#include <intrin.h>
#include <stdio.h>

static __declspec(noinline) unsigned hashed(const char *text) { unsigned value = 5381; while (*text) value = value * 33 ^ (unsigned char)*text++; return value; }

int main() {
    char words[64]; unsigned sum = 0;
    unsigned long long start = __rdtsc();
    wsprintfA(words, "GetSomething%d", 7);
    for (int i = 0; i < 400000; i++) { words[3] = (char)(65 + (i & 7)); sum += hashed(words); }
    unsigned long long work = __rdtsc() - start;
    start = __rdtsc(); unsigned long long count = 0;
    while (__rdtsc() - start < 3000000000ull) count++;
    start = __rdtsc(); Sleep(1000); unsigned long long slept = (__rdtsc() - start) / 100000000;
    printf("work %s, waited %s, a second is %d, sum %d\n", work < 300000000ull ? "quick" : "slow", count > 1000 ? "yes" : "no", slept >= 30 && slept <= 42, sum != 0);
    return 0;
}
