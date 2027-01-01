#include "guard.h"
#include <winsock2.h>
typedef LONG (NTAPI *make)(HANDLE *, ACCESS_MASK, void *);
typedef LONG (NTAPI *join)(HANDLE, HANDLE, HANDLE, void *, void *, LONG, ULONG_PTR, BOOLEAN *);
#define NT(name, type) ((type)GetProcAddress(GetModuleHandleA("ntdll.dll"), name))
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    HANDLE port = CreateIoCompletionPort(INVALID_HANDLE_VALUE, 0, 0, 1), packet = 0, timer = CreateWaitableTimerA(0, FALSE, 0);
    LARGE_INTEGER due; due.QuadPart = -50000; BOOLEAN already = 9;
    int made = (int)NT("NtCreateWaitCompletionPacket", make)(&packet, 1, 0);
    SetWaitableTimer(timer, &due, 0, 0, 0, FALSE);
    int joined = (int)NT("NtAssociateWaitCompletionPacket", join)(packet, port, timer, (void *)(ULONG_PTR)77, (void *)(ULONG_PTR)88, 0, 5, &already);
    DWORD size = 0; ULONG_PTR key = 0; OVERLAPPED *over = 0;
    int got = GetQueuedCompletionStatus(port, &size, &key, &over, 1000);
    say("packet %d %d %d %d\n", made, joined, got, key == 77 && (ULONG_PTR)over == 88 && size == 5);
    ULONG_PTR large = (ULONG_PTR)-1 / 3; PostQueuedCompletionStatus(port, 1, large, 0); key = 0; GetQueuedCompletionStatus(port, &size, &key, &over, 1000);
    say("key %d\n", key == large);
    WSADATA start; WSAStartup(0x202, &start);
    SOCKET one = WSASocketA(AF_INET, SOCK_STREAM, 0, 0, 0, WSA_FLAG_OVERLAPPED);
    struct sockaddr_in to = {0}, mine = {0}, peer = {0}; int room = sizeof mine;
    to.sin_family = AF_INET; to.sin_port = htons(80); to.sin_addr.s_addr = inet_addr("203.0.113.9");
    int before = getpeername(one, (void *)&peer, &room);
    connect(one, (void *)&to, sizeof to); CreateIoCompletionPort((HANDLE)one, port, 5, 0);
    room = sizeof mine; getsockname(one, (void *)&mine, &room); room = sizeof peer; getpeername(one, (void *)&peer, &room);
    say("names %d %d %d\n", before, peer.sin_addr.s_addr == to.sin_addr.s_addr, mine.sin_addr.s_addr != to.sin_addr.s_addr);
    char data[512]; WSABUF part = { sizeof data, data }; OVERLAPPED read = {0}; DWORD flags = 0, now = 0;
    int asked = WSARecv(one, &part, 1, &now, &flags, &read, 0), state = WSAGetLastError();
    int quiet = GetQueuedCompletionStatus(port, &size, &key, &over, 50);
    send(one, "GET / HTTP/1.1\r\nHost: sample.invalid\r\n\r\n", 40, 0);
    int came = GetQueuedCompletionStatus(port, &size, &key, &over, 5000);
    say("read %d %d %d %d %d\n", asked, state, quiet, came && key == 5 && over == &read && size > 0, data[0] == 'H');
    HANDLE folder = CreateFileA("C:\\Users\\demo\\Documents", 1, 7, 0, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, 0);
    static __attribute__((aligned(8))) char list[65536]; int files = 0, found = 0;
    while (GetFileInformationByHandleEx(folder, FileIdBothDirectoryInfo, list, sizeof list))
        for (FILE_ID_BOTH_DIR_INFO *entry = (void *)list;; entry = (void *)((char *)entry + entry->NextEntryOffset)) {
            files++; if (entry->FileNameLength == 16 && entry->FileName[0] == 'b' && entry->FileName[3] == 'k') found++;
            if (!entry->NextEntryOffset) break;
        }
    say("folder %d %d %d\n", files > 3, found, (int)GetLastError());
    return 0;
}
