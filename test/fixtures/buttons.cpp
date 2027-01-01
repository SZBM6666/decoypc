#include <windows.h>
#include <cstdio>
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
static HWND box, agree, next;
static DWORD WINAPI work(void* window) {
  volatile unsigned sum = 0;
  for (unsigned i = 0; i < 30000000; i++) sum += i;
  printf("worked\n"); PostMessageA((HWND)window, WM_APP, 0, 0); return 0;
}
static INT_PTR CALLBACK progress(HWND window, UINT message, WPARAM w, LPARAM) {
  if (message == WM_INITDIALOG) CloseHandle(CreateThread(0, 0, work, window, 0, 0));
  if (message == WM_APP) EndDialog(window, 1);
  if (message == WM_COMMAND && LOWORD(w) == IDCANCEL) EndDialog(window, 0);
  return FALSE;
}
static INT_PTR CALLBACK ask(HWND window, UINT message, WPARAM w, LPARAM) {
  char text[60];
  if (message == WM_INITDIALOG) SetDlgItemTextA(window, 11, "C:\\Tools");
  if (message == WM_COMMAND && LOWORD(w) == 40) { GetDlgItemTextA(window, 11, text, 60); GetWindowTextA(window, text + 30, 30); printf("%s into %s\n", text + 30, text); EndDialog(window, 7); }
  if (message == WM_COMMAND && LOWORD(w) == IDCANCEL) EndDialog(window, 0);
  return FALSE;
}
static LRESULT CALLBACK procedure(HWND window, UINT message, WPARAM w, LPARAM l) {
  if (message == WM_COMMAND && (HWND)l == agree) { printf("agreed %d\n", (int)SendMessageA(agree, BM_GETCHECK, 0, 0)); EnableWindow(next, TRUE); }
  if (message == WM_COMMAND && LOWORD(w) == 3) printf("cancelled\n");
  if (message == WM_COMMAND && (HWND)l == next) {
    printf("next %d\n", (int)(INT_PTR)GetPropA(next, "Owner"));
    printf("asked %d\n", (int)DialogBoxParamA(0, MAKEINTRESOURCEA(5), window, ask, 0));
    printf("progress %d\n", (int)DialogBoxParamA(0, MAKEINTRESOURCEA(6), window, progress, 0));
    PostQuitMessage(0);
  }
  return DefWindowProcA(window, message, w, l);
}
int main() {
  char text[60]; LoadStringA(0, 7, text, 60); printf("%s\n", text);
  WNDCLASSA kind{}; kind.lpfnWndProc = procedure; kind.lpszClassName = "Wizard"; RegisterClassA(&kind);
  box = CreateWindowA("Wizard", "Setup", WS_OVERLAPPEDWINDOW | WS_VISIBLE, 0, 0, 400, 300, 0, 0, 0, 0);
  CreateWindowA("BUTTON", "Cancel", WS_CHILD | WS_VISIBLE, 0, 0, 80, 20, box, (HMENU)3, 0, 0);
  agree = CreateWindowA("BUTTON", "I &accept the agreement", WS_CHILD | WS_VISIBLE | BS_AUTORADIOBUTTON, 0, 0, 80, 20, box, (HMENU)4, 0, 0);
  next = CreateWindowA("BUTTON", "&Next >", WS_CHILD | WS_VISIBLE | WS_DISABLED | BS_DEFPUSHBUTTON, 0, 0, 80, 20, box, (HMENU)5, 0, 0);
  SetPropA(next, "Owner", (HANDLE)77);
  MSG message; while (GetMessageA(&message, 0, 0, 0) > 0) { TranslateMessage(&message); DispatchMessageA(&message); }
  printf("end\n");
}
