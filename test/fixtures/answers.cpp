#include <windows.h>
#include <cstdio>
#include <cstdlib>
#include <string>
int main() {
  char line[256];
  FILE* p = _popen("whoami", "r");
  while (p && fgets(line, sizeof line, p)) printf("popen [%s]", line);
  printf("closed %d\n", p ? _pclose(p) : -1);
  printf("system %d\n", system("cd . > nul"));
  SECURITY_ATTRIBUTES sa{ sizeof sa, 0, TRUE };
  HANDLE out, in;
  CreatePipe(&out, &in, &sa, 0);
  SetHandleInformation(out, HANDLE_FLAG_INHERIT, 0);
  STARTUPINFOA si{ sizeof si }; si.dwFlags = STARTF_USESTDHANDLES; si.hStdOutput = si.hStdError = in;
  PROCESS_INFORMATION pi{};
  char cmd[] = "cmd.exe /c hostname & netsh wlan show profiles";
  if (!CreateProcessA(0, cmd, 0, 0, TRUE, CREATE_NO_WINDOW, 0, 0, &si, &pi)) return 1;
  CloseHandle(in);
  std::string all; DWORD n;
  while (ReadFile(out, line, sizeof line, &n, 0) && n) all.append(line, n);
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code; GetExitCodeProcess(pi.hProcess, &code);
  printf("pipe %lu bytes code %lu [%s]\n", (unsigned long)all.size(), code, all.substr(0, 200).c_str());
  HANDLE server = CreateNamedPipeA("\\\\.\\pipe\\demo", PIPE_ACCESS_DUPLEX, 0, 1, 512, 512, 0, 0), client = CreateFileA("\\\\.\\pipe\\demo", GENERIC_READ | GENERIC_WRITE, 0, 0, OPEN_EXISTING, 0, 0);
  WriteFile(client, "ping", 4, &n, 0); ReadFile(server, line, 256, &n, 0); printf("server got %.*s\n", (int)n, line);
  WriteFile(server, "pong!", 5, &n, 0); ReadFile(client, line, 256, &n, 0); printf("client got %.*s\n", (int)n, line);
  CloseHandle(server); BOOL ok = ReadFile(client, line, 256, &n, 0); printf("after close %d %lu\n", ok, GetLastError());
  HANDLE nul = CreateFileA("\\\\.\\NUL", GENERIC_WRITE, 0, 0, OPEN_EXISTING, 0, 0); printf("nul %d\n", nul != INVALID_HANDLE_VALUE);
  OVERLAPPED ov{}; ov.hEvent = CreateEventA(0, TRUE, FALSE, 0);
  char self[260]; GetModuleFileNameA(0, self, 260);
  HANDLE f = CreateFileA(self, GENERIC_READ, FILE_SHARE_READ, 0, OPEN_EXISTING, FILE_FLAG_OVERLAPPED, 0);
  ok = ReadFile(f, line, 2, 0, &ov); WaitForSingleObject(ov.hEvent, INFINITE); GetOverlappedResult(f, &ov, &n, TRUE); printf("overlapped %lu %.2s\n", n, line);
  ov.Offset = 0x7ffffff; ok = ReadFile(f, line, 2, &n, &ov); printf("past end %d %lu\n", ok, GetLastError());
}
