#include "guard.h"
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    const char *way = count > 1 ? words[1] : "1", *to = "C:\\Users\\demo\\AppData\\Local\\Temp\\helper.dll";
    CopyFileA("C:\\Users\\demo\\Downloads\\service.dll", to, FALSE);
    char line[400];
    wsprintfA(line, *way == '1' ? "rundll32.exe \"%s\",collect now" : *way == '2' ? "rundll32 %s,#3 now" : *way == '3' ? "C:\\Windows\\System32\\regsvr32.exe /s \"%s\"" : "cmd.exe /c rundll32 %s collect", to);
    STARTUPINFOA start = { sizeof start };
    PROCESS_INFORMATION made;
    say("%d\n", CreateProcessA(NULL, line, NULL, NULL, FALSE, 0, NULL, NULL, &start, &made));
    WaitForSingleObject(made.hProcess, 60000);
    return 0;
}
