#include "guard.h"

int main(int words_given, char **words) {
    HMODULE library = LoadLibraryA("library.dll");
    if (!library) { say("no library %lu\n", GetLastError()); return 1; }
    int (*answer)(int) = (int (*)(int))GetProcAddress(library, "answer");
    say("library answers %d\n", answer(7));
    return 0;
}
