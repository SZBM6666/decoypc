#include <windows.h>
#include <commctrl.h>
#include <cstdio>
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "comctl32.lib")
int main() {
  InitCommonControls();
  HWND tabs = CreateWindowExW(0, WC_TABCONTROLW, L"", WS_POPUP, 0, 0, 300, 200, 0, 0, 0, 0);
  int empty = (int)SendMessageW(tabs, TCM_DELETEALLITEMS, 0, 0);
  TCITEMW tab = {TCIF_TEXT | TCIF_PARAM}; tab.lParam = 7;
  wchar_t name[20]; tab.pszText = wcscpy(name, L"General");
  int first = (int)SendMessageW(tabs, TCM_INSERTITEMW, 0, (LPARAM)&tab);
  TCITEMA other = {TCIF_TEXT}; char more[20]; other.pszText = strcpy(more, "More");
  int second = (int)SendMessageA(tabs, TCM_INSERTITEMA, 9, (LPARAM)&other);
  char read[20]; TCITEMA back = {TCIF_TEXT | TCIF_PARAM}; back.pszText = read; back.cchTextMax = 20;
  SendMessageA(tabs, TCM_GETITEMA, 0, (LPARAM)&back);
  int before = (int)SendMessageW(tabs, TCM_SETCURSEL, 1, 0);
  printf("tabs %d %d %d %s %d count %d selected %d %d\n", empty, first, second, read, (int)back.lParam, (int)SendMessageW(tabs, TCM_GETITEMCOUNT, 0, 0), before, (int)SendMessageW(tabs, TCM_GETCURSEL, 0, 0));
  HWND list = CreateWindowExW(0, WC_LISTVIEWW, L"", WS_POPUP | LVS_REPORT, 0, 0, 300, 200, 0, 0, 0, 0);
  LVCOLUMNW column = {LVCF_WIDTH}; int columns = (int)SendMessageW(list, LVM_INSERTCOLUMNW, 0, (LPARAM)&column);
  LVITEMW row = {LVIF_TEXT | LVIF_PARAM}; row.lParam = 11; row.pszText = name;
  int at = (int)SendMessageW(list, LVM_INSERTITEMW, 0, (LPARAM)&row);
  wchar_t size[20]; row.iSubItem = 1; row.pszText = wcscpy(size, L"12 KB"); SendMessageW(list, LVM_SETITEMTEXTW, 0, (LPARAM)&row);
  wchar_t cell[20]; LVITEMW ask = {}; ask.iSubItem = 1; ask.pszText = cell; ask.cchTextMax = 20;
  int length = (int)SendMessageW(list, LVM_GETITEMTEXTW, 0, (LPARAM)&ask);
  printf("rows %d %d %ls %d count %d\n", columns, at, cell, length, (int)SendMessageW(list, LVM_GETITEMCOUNT, 0, 0));
  HWND tree = CreateWindowExW(0, WC_TREEVIEWW, L"", WS_POPUP, 0, 0, 300, 200, 0, 0, 0, 0);
  TVINSERTSTRUCTW leaf = {}; leaf.item.mask = TVIF_TEXT; leaf.item.pszText = name;
  LRESULT branch = SendMessageW(tree, TVM_INSERTITEMW, 0, (LPARAM)&leaf);
  int grown = (int)SendMessageW(tree, TVM_GETCOUNT, 0, 0), gone = (int)SendMessageW(tree, TVM_DELETEITEM, 0, (LPARAM)TVI_ROOT);
  printf("tree %d %d %d %d\n", branch != 0, grown, gone, (int)SendMessageW(tree, TVM_GETCOUNT, 0, 0));
}
