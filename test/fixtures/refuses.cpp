#include <windows.h>
#include <objbase.h>
#include <rpc.h>
#include <stdio.h>
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "rpcrt4.lib")
int main() {
  GUID id = {1};
  printf("start\n");
  HRESULT one = CoAllowUnmarshalerCLSID(id);
  unsigned long two = 0; RPC_STATUS three = RpcMgmtInqDefaultProtectLevel(10, &two);
  printf("answers %d %d\n", FAILED(one), three != 0);
}
