#include "guard.h"
static CRITICAL_SECTION gate;
static volatile long total, inside, clash, wrong;
static DWORD tls, fls, fls2;
static DWORD WINAPI worker(void *given) {
    long mine = (long)(ULONG_PTR)given;
    TlsSetValue(tls, (void *)(ULONG_PTR)(mine * 7)); FlsSetValue(fls, (void *)(ULONG_PTR)(mine * 11));
    for (int i = 0; i < 30000; i++) {
        EnterCriticalSection(&gate);
        if (inside) clash++;
        inside = mine;
        EnterCriticalSection(&gate);
        long seen = total;
        for (volatile int k = 0; k < 7; k++);
        LeaveCriticalSection(&gate);
        if (inside != mine) clash++;
        total = seen + 1;
        inside = 0;
        LeaveCriticalSection(&gate);
        SetLastError(5);
        if (TlsGetValue(tls) != (void *)(ULONG_PTR)(mine * 7) || GetLastError()) wrong++;
        SetLastError(5);
        if (FlsGetValue(fls) != (void *)(ULONG_PTR)(mine * 11) || GetLastError()) wrong++;
        if (FlsGetValue(fls2)) wrong++;
    }
    return 0;
}
static DWORD WINAPI prober(void *given) { return TryEnterCriticalSection(&gate) ? 1 : 0; }
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    InitializeCriticalSection(&gate);
    tls = TlsAlloc(); fls = FlsAlloc(0); fls2 = FlsAlloc(0);
    HANDLE all[4]; DWORD id, code = 9;
    for (int i = 0; i < 4; i++) all[i] = CreateThread(0, 0, worker, (void *)(ULONG_PTR)(i + 1), 0, &id);
    WaitForMultipleObjects(4, all, 1, INFINITE);
    EnterCriticalSection(&gate);
    HANDLE one = CreateThread(0, 0, prober, 0, 0, &id);
    WaitForSingleObject(one, INFINITE); GetExitCodeThread(one, &code);
    LeaveCriticalSection(&gate);
    say("total %d clash %d wrong %d try %d fls %d\n", (int)total, (int)clash, (int)wrong, (int)code, FlsGetValue(5000) == 0);
    return 0;
}
