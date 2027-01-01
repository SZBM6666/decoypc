#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <winternl.h>
#include <cstdio>
#pragma comment(lib, "ws2_32.lib")
struct Info { LARGE_INTEGER timeout; ULONG count, exclusive; HANDLE handle; ULONG events; NTSTATUS status; };
typedef NTSTATUS(NTAPI* Create)(PHANDLE, ACCESS_MASK, POBJECT_ATTRIBUTES, PIO_STATUS_BLOCK, PLARGE_INTEGER, ULONG, ULONG, ULONG, ULONG, PVOID, ULONG);
typedef NTSTATUS(NTAPI* Control)(HANDLE, HANDLE, PVOID, PVOID, PIO_STATUS_BLOCK, ULONG, PVOID, ULONG, PVOID, ULONG);
typedef NTSTATUS(NTAPI* Cancel)(HANDLE, PIO_STATUS_BLOCK, PIO_STATUS_BLOCK);
typedef NTSTATUS(NTAPI* Pipe)(PHANDLE, ULONG, POBJECT_ATTRIBUTES, PIO_STATUS_BLOCK, ULONG, ULONG, ULONG, ULONG, ULONG, ULONG, ULONG, ULONG, ULONG, PLARGE_INTEGER);
typedef NTSTATUS(NTAPI* Open)(PHANDLE, ACCESS_MASK, POBJECT_ATTRIBUTES, PIO_STATUS_BLOCK, ULONG, ULONG);
typedef NTSTATUS(NTAPI* Query)(HANDLE, ULONG, PVOID, ULONG, PULONG);
template <class T> T from(const char* name) { return (T)GetProcAddress(GetModuleHandleA("ntdll.dll"), name); }
static void named(OBJECT_ATTRIBUTES& a, UNICODE_STRING& u, const wchar_t* text, HANDLE root) { u.Buffer = (wchar_t*)text; u.Length = (USHORT)(wcslen(text) * 2); u.MaximumLength = u.Length + 2; a = { sizeof a, root, &u, 0x40, 0, 0 }; }
int main() {
  WSADATA wsa; WSAStartup(0x202, &wsa);
  OBJECT_ATTRIBUTES a; UNICODE_STRING u; IO_STATUS_BLOCK made{}, one{}, two{}, gone{}; HANDLE device = 0;
  named(a, u, L"\\Device\\Afd\\Test", 0);
  printf("device %lx\n", from<Create>("NtCreateFile")(&device, SYNCHRONIZE, &a, &made, 0, 0, 3, 1, 0, 0, 0));
  HANDLE port = CreateIoCompletionPort(device, 0, 7, 0);
  addrinfo* found; getaddrinfo("poll.example", "8080", 0, &found);
  SOCKET s = socket(AF_INET, SOCK_STREAM, 0), base = 0; DWORD n; u_long on = 1; ioctlsocket(s, FIONBIO, &on);
  WSAIoctl(s, 0x48000022, 0, 0, &base, sizeof base, &n, 0, 0);
  connect(s, found->ai_addr, (int)found->ai_addrlen);
  auto control = from<Control>("NtDeviceIoControlFile"); DWORD size; ULONG_PTR key; OVERLAPPED* which;
  Info want{ {}, 1, 0, (HANDLE)base, 4 | 0x100, 0 }; want.timeout.QuadPart = MAXLONGLONG;
  control(device, 0, 0, &one, &one, 0x12024, &want, sizeof want, &want, sizeof want);
  GetQueuedCompletionStatus(port, &size, &key, &which, 5000); printf("writable %lx key %d same %d\n", want.events, (int)key, (void*)which == (void*)&one);
  char room[600]; int got = recv(s, room, 600, 0); printf("early %d %d\n", got, WSAGetLastError());
  Info read{ {}, 1, 0, (HANDLE)base, 1 | 8, 0 };
  printf("pending %lx\n", control(device, 0, 0, &two, &two, 0x12024, &read, sizeof read, &read, sizeof read));
  printf("cancel %lx\n", from<Cancel>("NtCancelIoFileEx")(device, &two, &gone));
  GetQueuedCompletionStatus(port, &size, &key, &which, 5000); printf("cancelled %lx\n", (ULONG)two.Status);
  send(s, "GET / HTTP/1.1\r\nHost: poll.example\r\n\r\n", 39, 0);
  read.events = 1 | 8; control(device, 0, 0, &two, &two, 0x12024, &read, sizeof read, &read, sizeof read);
  GetQueuedCompletionStatus(port, &size, &key, &which, 5000); got = recv(s, room, 600, 0); printf("readable %lx %.12s\n", read.events & 1, got > 0 ? room : "none");
  HANDLE root = 0, mine = 0, theirs = 0; LARGE_INTEGER wait; wait.QuadPart = -500000;
  named(a, u, L"\\Device\\NamedPipe\\", 0); from<Open>("NtOpenFile")(&root, GENERIC_READ, &a, &made, 3, 0);
  named(a, u, L"", root); printf("pipe %lx", from<Pipe>("NtCreateNamedPipeFile")(&mine, GENERIC_READ | SYNCHRONIZE, &a, &made, 3, 2, 0x20, 0, 0, 0, 1, 4096, 4096, &wait));
  named(a, u, L"", mine); printf(" %lx\n", from<Open>("NtOpenFile")(&theirs, GENERIC_WRITE | SYNCHRONIZE, &a, &made, 3, 0x20));
  WriteFile(theirs, "through", 7, &size, 0); CloseHandle(theirs); ReadFile(mine, room, 600, &size, 0); printf("read %.*s", (int)size, room); BOOL again = ReadFile(mine, room, 600, &size, 0); printf(" then %d\n", again);
  HANDLE other = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, FALSE, 0x900); PROCESS_BASIC_INFORMATION basic{}; PEB peb{}; RTL_USER_PROCESS_PARAMETERS start{}; wchar_t line[200]{}; SIZE_T done;
  from<Query>("NtQueryInformationProcess")(other, 0, &basic, sizeof basic, 0);
  ReadProcessMemory(other, basic.PebBaseAddress, &peb, sizeof peb, &done); ReadProcessMemory(other, peb.ProcessParameters, &start, sizeof start, &done); ReadProcessMemory(other, start.CommandLine.Buffer, line, start.CommandLine.Length, &done);
  printf("started %ls none %d\n", line, ReadProcessMemory(other, 0, line, 8, &done));
}
