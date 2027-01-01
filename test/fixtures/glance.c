#include "guard.h"
#include <tlhelp32.h>
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    HANDLE all = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0); PROCESSENTRY32 entry = { sizeof entry }; DWORD id = 0;
    for (BOOL more = Process32First(all, &entry); more; more = Process32Next(all, &entry)) if (!lstrcmpiA(entry.szExeFile, "explorer.exe")) id = entry.th32ProcessID;
    HANDLE desk = OpenProcess(PROCESS_VM_READ | PROCESS_QUERY_INFORMATION, FALSE, id); char room[256]; SIZE_T got = 0;
    int good = ReadProcessMemory(desk, GetModuleHandleA("ntdll.dll"), room, sizeof room, &got);
    say("read %d %d\n", id != 0, good); return 0;
}
