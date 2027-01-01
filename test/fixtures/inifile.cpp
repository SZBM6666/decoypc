#include <windows.h>
#include <cstdio>
static void show(const char *title, const char *list) { printf("%s", title); for (; *list; list += strlen(list) + 1) printf(" <%s>", list); printf("\n"); }
int main() {
  char path[MAX_PATH], list[200], tight[8]; GetTempPathA(MAX_PATH, path); strcat(path, "demo.ini");
  WritePrivateProfileStringA("General", "Color", "red", path);
  WritePrivateProfileStringA("Window", "Width", "640", path);
  WritePrivateProfileStringA("General", "Size", "\" 12 \"", path);
  WritePrivateProfileStringA("general", "Color", "blue", path);
  DWORD length = GetPrivateProfileSectionNamesA(list, sizeof list, path); show("sections", list);
  GetPrivateProfileStringA("General", 0, "", list, sizeof list, path); show("keys", list);
  GetPrivateProfileSectionA("General", list, sizeof list, path); show("lines", list);
  DWORD cut = GetPrivateProfileSectionNamesA(tight, sizeof tight, path); show("cut", tight);
  GetPrivateProfileStringA("General", "Color", "none", list, sizeof list, path);
  printf("%lu %lu %s %u\n", length, cut, list, GetPrivateProfileIntA("Window", "Width", 1, path));
  WritePrivateProfileStringA("General", "Color", 0, path); WritePrivateProfileStringA("Window", 0, 0, path);
  GetPrivateProfileStringA("General", "Color", "none", list, sizeof list, path);
  printf("%s %u", list, GetPrivateProfileIntA("Window", "Width", 1, path));
  GetPrivateProfileStringA("General", "Size", "", list, sizeof list, path); printf(" [%s]\n", list);
}
