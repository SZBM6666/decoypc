#include "guard.h"

static unsigned char hidden[] = {
#ifdef _WIN64
    0xb8 ^ 0x5a, 0x2a ^ 0x5a, 0x5a, 0x5a, 0x5a, 0xc3 ^ 0x5a,
#else
    0xb8 ^ 0x5a, 0x2a ^ 0x5a, 0x5a, 0x5a, 0x5a, 0xc3 ^ 0x5a,
#endif
};
static unsigned char note[] = { 'u'^0x5a,'n'^0x5a,'p'^0x5a,'a'^0x5a,'c'^0x5a,'k'^0x5a,'e'^0x5a,'d'^0x5a,'-'^0x5a,'s'^0x5a,'e'^0x5a,'c'^0x5a,'r'^0x5a,'e'^0x5a,'t'^0x5a,'-'^0x5a,'n'^0x5a,'o'^0x5a,'t'^0x5a,'e'^0x5a, 0x5a };

int main(int words_given, char **words) {
    DWORD old;
    unsigned char *room = VirtualAlloc(NULL, 4096, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    for (unsigned i = 0; i < sizeof hidden; i++) room[i] = hidden[i] ^ 0x5a;
    for (unsigned i = 0; i < sizeof note; i++) room[64 + i] = note[i] ^ 0x5a;
    VirtualProtect(room, 4096, PAGE_EXECUTE_READ, &old);
    say("answer %d\n", ((int (*)(void))room)());
    return 0;
}
