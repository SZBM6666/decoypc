#include "guard.h"

static int child(void) {
    char word[32] = "";
    GetEnvironmentVariableA("DEMO_WORD", word, sizeof word);
    say("child says %s from %lu\n", word, GetCurrentProcessId());
    return 7;
}

int main(int words_given, char **words) {
    if (!on_fake_pc()) return 1;
    if (words_given > 1 && strcmp(words[1], "child") == 0) return child();
    char self[MAX_PATH], line[MAX_PATH + 16], heard[128] = "";
    HANDLE from, to;
    SECURITY_ATTRIBUTES share = { sizeof share, NULL, TRUE };
    CreatePipe(&from, &to, &share, 0);
    GetModuleFileNameA(NULL, self, sizeof self);
    CopyFileA(self, "C:\\Users\\demo\\AppData\\Local\\Temp\\helper.exe", FALSE);
    wsprintfA(line, "\"C:\\Users\\demo\\AppData\\Local\\Temp\\helper.exe\" child");
    SetEnvironmentVariableA("DEMO_WORD", "hello");
    STARTUPINFOA start = { sizeof start };
    start.dwFlags = STARTF_USESTDHANDLES;
    start.hStdOutput = start.hStdError = to;
    PROCESS_INFORMATION made;
    if (!CreateProcessA(NULL, line, NULL, NULL, TRUE, 0, NULL, NULL, &start, &made)) return 2;
    CloseHandle(to);
    DWORD size = 0, code = 0;
    ReadFile(from, heard, sizeof heard - 1, &size, NULL);
    WaitForSingleObject(made.hProcess, INFINITE);
    GetExitCodeProcess(made.hProcess, &code);
    say("heard [%s] code %lu\n", strtok(heard, "\r\n"), code);
    return 0;
}
