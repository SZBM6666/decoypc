#include "guard.h"
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    HANDLE file; DWORD done; char byte = 'x';
    if (count > 1) { file = CreateFileA("C:\\Users\\Public\\runs.txt", FILE_APPEND_DATA, 0, 0, OPEN_ALWAYS, 0, 0); WriteFile(file, &byte, 1, &done, 0); CloseHandle(file); return 0; }
    char self[MAX_PATH], line[600]; GetModuleFileNameA(0, self, sizeof self);
    CopyFileA(self, "C:\\Users\\Public\\part.tmp", 0);
    wsprintfA(line, "\"C:\\Users\\Public\\part.tmp\" /from \"%s\"", self);
    STARTUPINFOA start = {sizeof start}; PROCESS_INFORMATION made;
    int fine = CreateProcessA(0, line, 0, 0, 0, 0, 0, 0, &start, &made);
    WaitForSingleObject(made.hProcess, INFINITE);
    file = CreateFileA("C:\\Users\\Public\\runs.txt", GENERIC_READ, 0, 0, OPEN_EXISTING, 0, 0);
    say("started %d runs %d\n", fine, (int)GetFileSize(file, 0));
    return 0;
}
