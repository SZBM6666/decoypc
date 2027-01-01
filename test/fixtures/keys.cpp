#include <windows.h>
#include <stdio.h>

int main() {
    HANDLE in = CreateFileA("CONIN$", GENERIC_READ | GENERIC_WRITE, 3, 0, OPEN_EXISTING, 0, 0), out = CreateFileA("CONOUT$", GENERIC_READ | GENERIC_WRITE, 3, 0, OPEN_EXISTING, 0, 0), file = CreateFileA("C:\\Users\\demo\\notes.tmp", GENERIC_WRITE, 0, 0, CREATE_ALWAYS, 0, 0);
    DWORD mode = 0, count = 0, got = 0; INPUT_RECORD keys[8]; CONSOLE_SCREEN_BUFFER_INFO screen;
    BOOL done = GetConsoleMode(in, &mode);
    printf("mode %d", done); done = GetConsoleMode(file, &mode); printf(" file %d %lu\n", done, GetLastError());
    done = GetConsoleScreenBufferInfo(out, &screen);
    printf("screen %d wide %d\n", done, screen.dwSize.X > 40);
    GetNumberOfConsoleInputEvents(in, &count);
    printf("waiting keys %lu\n", count);
    while (count && ReadConsoleInputW(in, keys, 1, &got) && got == 1) {
        if (keys[0].EventType == KEY_EVENT) printf("key %d %s\n", keys[0].Event.KeyEvent.wVirtualKeyCode, keys[0].Event.KeyEvent.bKeyDown ? "down" : "up");
        GetNumberOfConsoleInputEvents(in, &count);
    }
    printf("nothing more %lu\n", WaitForSingleObject(in, 500));
    fflush(stdout);
    WriteFile(out, "straight to the screen\n", 23, &got, 0);
    return 0;
}
