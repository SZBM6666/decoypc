#include <windows.h>
#include <shlwapi.h>
#include <cstdio>
#pragma comment(lib, "shlwapi.lib")
static int ran;
static void CALLBACK note(ULONG_PTR value) { ran += (int)value; }
typedef LONG(NTAPI *Queue)(HANDLE, HANDLE, void *, void *, void *, void *);
int main(int count, char **) {
  char shared[MAX_PATH], folder[MAX_PATH];
  int length = PathCommonPrefixA("C:\\Data\\One\\a.txt", "c:\\data\\Two\\b.txt", shared);
  SetDllDirectoryA("C:\\Data"); DWORD size = GetDllDirectoryA(MAX_PATH, folder);
  printf("%s %d %s %lu\n", shared, length, folder, size);
  Queue queue = (Queue)GetProcAddress(GetModuleHandleA("ntdll.dll"), "NtQueueApcThreadEx");
  LONG own = queue(GetCurrentThread(), 0, (void *)note, (void *)5, 0, 0);
  SleepEx(10, TRUE);
  printf("own %ld ran %d bad %d\n", own, ran, queue((HANDLE)0x7770, 0, (void *)note, 0, 0, 0) < 0);
  HANDLE copy = 0;
  DuplicateHandle(GetCurrentProcess(), GetCurrentThread(), GetCurrentProcess(), &copy, 0, FALSE, DUPLICATE_SAME_ACCESS);
  LONG again = queue(copy, 0, (void *)note, (void *)2, 0, 0);
  SleepEx(10, TRUE);
  printf("copy %d %ld ran %d\n", copy != 0 && copy != GetCurrentThread(), again, ran);
  if (count > 1) return 0;
  STARTUPINFOA start = {sizeof start}; PROCESS_INFORMATION made;
  char command[] = "C:\\Windows\\System32\\notepad.exe";
  if (!CreateProcessA(0, command, 0, 0, FALSE, CREATE_SUSPENDED, 0, 0, &start, &made)) return 1;
  printf("other %ld\n", queue(made.hThread, 0, (void *)note, (void *)1, 0, 0));
  TerminateProcess(made.hProcess, 0);
}
