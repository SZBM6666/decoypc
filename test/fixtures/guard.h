#include <winsock2.h>
#include <windows.h>
#include <winhttp.h>
#include <intrin.h>
#include <stdarg.h>
#include <string.h>

static int on_fake_pc(void) {
    char name[32] = "";
    GetEnvironmentVariableA("USERNAME", name, sizeof name);
    return strcmp(name, "demo") == 0;
}

static int say(const char *shape, ...) {
    char line[1024];
    DWORD count;
    va_list values;
    va_start(values, shape);
    int size = wvsprintfA(line, shape, values);
    va_end(values);
    WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), line, size, &count, NULL);
    return size;
}

#ifdef SMALL
#define main program
int main(int count, char **words);
void __getmainargs(int *count, char ***words, char ***variables, int wild, int *mode);

void start(void) {
    int count, mode = 0;
    char **words, **variables;
    __getmainargs(&count, &words, &variables, 0, &mode);
    ExitProcess(main(count, words));
}
#endif
