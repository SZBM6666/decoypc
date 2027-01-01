#define COBJMACROS
#define INITGUID
#include "guard.h"
#include <shobjidl.h>
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    CoInitialize(0);
    ITaskbarList3 *bar = 0; volatile int before = 0x1234;
    HRESULT made = CoCreateInstance(&CLSID_TaskbarList, 0, CLSCTX_INPROC_SERVER, &IID_ITaskbarList3, (void **)&bar);
    int first = ITaskbarList3_HrInit(bar), sum = 0;
    for (int i = 0; i < 5; i++) sum += ITaskbarList3_SetProgressValue(bar, GetDesktopWindow(), i, 5);
    sum += ITaskbarList3_SetProgressState(bar, GetDesktopWindow(), TBPF_NORMAL);
    say("bar %d %d %d %x\n", (int)made, first, sum, before);
    char *page = VirtualAlloc(0, 4096, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE); DWORD old = 7;
    page[0] = 'k';
    int bad = VirtualProtect(page, 4, PAGE_GUARD, &old), reason = GetLastError();
    say("guard only %d %d %d %c\n", bad, reason, (int)old, page[0]);
    say("fine %d %d\n", (int)VirtualProtect(page, 4, PAGE_EXECUTE_READ, &old), (int)old);
    void *wrong = VirtualAlloc(0, 4096, MEM_COMMIT | MEM_RESERVE, 0); reason = GetLastError();
    char *local = VirtualAllocExNuma(GetCurrentProcess(), 0, 5000, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE, 0);
    if (local) local[4999] = 1;
    say("alloc %d %d %d\n", wrong != 0, reason, local != 0);
    return 0;
}
