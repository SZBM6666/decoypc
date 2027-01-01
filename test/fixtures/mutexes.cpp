#include <windows.h>
#include <stdio.h>
#include <string.h>

static unsigned long made(const char *name, HANDLE *out) { SetLastError(0); *out = CreateMutexA(0, TRUE, name); return GetLastError(); }

int main(int count, char **words) {
    HANDLE one, two; unsigned long code;
    if (count > 1 && !strcmp(words[1], "again")) { Sleep(200); code = made("single.example", &one); printf("second program %lu\n", code); return 0; }
    code = made("single.example", &one); printf("first %lu", code);
    code = made("single.example", &two); printf(" twice %lu", code);
    CloseHandle(two); two = OpenMutexA(SYNCHRONIZE, FALSE, "single.example"); printf(" open %d", two != 0);
    CloseHandle(two); CloseHandle(one);
    two = OpenMutexA(SYNCHRONIZE, FALSE, "single.example"); code = GetLastError(); printf(" closed %d %lu", two != 0, code);
    code = made("single.example", &one); printf(" new %lu\n", code);
    char path[MAX_PATH], line[MAX_PATH + 16]; GetModuleFileNameA(0, path, MAX_PATH); sprintf_s(line, "\"%s\" again", path);
    STARTUPINFOA start = { sizeof start }; PROCESS_INFORMATION info;
    fflush(stdout);
    CreateProcessA(path, line, 0, 0, FALSE, 0, 0, 0, &start, &info);
    return 0;
}
