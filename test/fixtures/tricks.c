#include "guard.h"

static volatile int caught;

static LONG CALLBACK watch(EXCEPTION_POINTERS *info) {
    DWORD code = info->ExceptionRecord->ExceptionCode;
#ifdef _WIN64
#define PLACE info->ContextRecord->Rip
#else
#define PLACE info->ContextRecord->Eip
#endif
    if (code == EXCEPTION_BREAKPOINT) { caught |= 1; PLACE += 1; return EXCEPTION_CONTINUE_EXECUTION; }
    if (code == EXCEPTION_ILLEGAL_INSTRUCTION) { caught |= 2; PLACE += 2; return EXCEPTION_CONTINUE_EXECUTION; }
    if (code == EXCEPTION_ACCESS_VIOLATION) { caught |= 4; PLACE += 2; return EXCEPTION_CONTINUE_EXECUTION; }
    if (code == 0xe0001234) { caught |= 8; return EXCEPTION_CONTINUE_EXECUTION; }
    return EXCEPTION_CONTINUE_SEARCH;
}

int main(int words_given, char **words) {
    int cpu[4];
    char brand[49] = "";
    AddVectoredExceptionHandler(1, watch);
    __asm__ volatile("int3");
    __asm__ volatile("ud2");
    __asm__ volatile("movb (%0), %%al" : : "a"((void *)0));
    RaiseException(0xe0001234, 0, 0, NULL);
    for (int i = 0; i < 3; i++) { __cpuid(cpu, 0x80000002 + i); memcpy(brand + i * 16, cpu, 16); }
    unsigned long long first = __rdtsc();
    Sleep(1000);
    unsigned long long spent = __rdtsc() - first;
    unsigned word = 0;
    __asm__ volatile("movd %1, %%xmm0\n\tpextrw $1, %%xmm0, %0" : "=r"(word) : "r"(0xabcd1234) : "xmm0");
    say("caught %d word %x waited %d cpu %s\n", caught, word, spent > 1000000000ULL, brand);
    return 0;
}
