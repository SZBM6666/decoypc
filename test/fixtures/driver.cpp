#include <windows.h>
#include <cstdio>
#pragma comment(lib, "advapi32.lib")
int main() {
  DWORD start = GetTickCount(), step = 0;
  while (!step) step = GetTickCount() - start;
  printf("step %lu\n", step);
  char path[MAX_PATH]; GetModuleFileNameA(0, path, MAX_PATH); strcpy(strrchr(path, '\\') + 1, "filter.sys");
  SC_HANDLE manager = OpenSCManagerA(0, 0, SC_MANAGER_ALL_ACCESS), service = CreateServiceA(manager, "Filter", "Filter", SERVICE_ALL_ACCESS, SERVICE_KERNEL_DRIVER, SERVICE_DEMAND_START, SERVICE_ERROR_NORMAL, path, 0, 0, 0, 0, 0);
  printf("service %d\n", service != 0);
}
