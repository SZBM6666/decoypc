#include "guard.h"
static long direct(int number, HANDLE handle) {
    long result;
#ifdef _WIN64
    __asm__ volatile("movq %2, %%r10\n syscall" : "=a"(result) : "a"((long long)number), "r"(handle) : "r10", "rcx", "r11", "memory");
#else
    __asm__ volatile("push %2\n push $0\n movl %%esp, %%edx\n int $0x2e\n addl $8, %%esp" : "=a"(result) : "a"(number), "r"(handle) : "edx", "ecx", "memory", "cc");
#endif
    return result;
}
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    unsigned char *stub = (unsigned char *)GetProcAddress(GetModuleHandleA("ntdll.dll"), "NtClose");
    HANDLE event = CreateEventA(NULL, FALSE, FALSE, NULL);
    DWORD seen = GetFileAttributesA("C:\\Windows\\System32\\drivers\\vmmouse.sys");
    say("machine %d closed %lx\n", seen != INVALID_FILE_ATTRIBUTES, direct(*(int *)(stub + (sizeof(void *) == 8 ? 4 : 1)), event));
    return 0;
}
