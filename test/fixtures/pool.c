#include "guard.h"
static SRWLOCK lock = SRWLOCK_INIT;
static volatile LONG ticks, works, waits, old, same;
static DWORD home;
static void NTAPI on_timer(PTP_CALLBACK_INSTANCE one, void *given, PTP_TIMER timer) { AcquireSRWLockExclusive(&lock); ticks++; if (GetCurrentThreadId() == home) same++; ReleaseSRWLockExclusive(&lock); }
static void NTAPI on_work(PTP_CALLBACK_INSTANCE one, void *given, PTP_WORK work) { InterlockedAdd(&works, *(LONG *)given); }
static void NTAPI on_wait(PTP_CALLBACK_INSTANCE one, void *given, PTP_WAIT wait, TP_WAIT_RESULT result) { waits = 10 + (LONG)result; SetEvent((HANDLE)given); }
static void CALLBACK on_old(void *given, BOOLEAN late) { old += late ? 1 : 100; if (old == 3) SetEvent((HANDLE)given); }
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    home = GetCurrentThreadId();
    LARGE_INTEGER soon; soon.QuadPart = -10000;
    FILETIME due = { soon.LowPart, (DWORD)soon.HighPart };
    PTP_TIMER timer = CreateThreadpoolTimer(on_timer, 0, 0);
    AcquireSRWLockExclusive(&lock);
    SetThreadpoolTimer(timer, &due, 0, 0);
    Sleep(20);
    int early = ticks;
    ReleaseSRWLockExclusive(&lock);
    Sleep(20);
    WaitForThreadpoolTimerCallbacks(timer, FALSE); CloseThreadpoolTimer(timer);
    LONG step = 5; PTP_WORK work = CreateThreadpoolWork(on_work, &step, 0);
    for (int i = 0; i < 4; i++) SubmitThreadpoolWork(work);
    WaitForThreadpoolWorkCallbacks(work, FALSE); CloseThreadpoolWork(work);
    HANDLE event = CreateEventA(0, FALSE, FALSE, 0), done = CreateEventA(0, FALSE, FALSE, 0);
    PTP_WAIT wait = CreateThreadpoolWait(on_wait, done, 0);
    SetThreadpoolWait(wait, event, 0); SetEvent(event); WaitForSingleObject(done, 5000);
    HANDLE queued; CreateTimerQueueTimer(&queued, 0, on_old, done, 5, 5, 0);
    WaitForSingleObject(done, 5000); DeleteTimerQueueTimer(0, queued, INVALID_HANDLE_VALUE);
    say("timer %d %d %d\nwork %d\nwait %d\nqueue %d\n", early, (int)ticks, (int)same, (int)works, (int)waits, old >= 3);
    return 0;
}
