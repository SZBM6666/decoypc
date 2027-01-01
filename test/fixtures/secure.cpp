#define SECURITY_WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <security.h>
#include <schannel.h>
#include <cstdio>
#include <string>
#pragma comment(lib, "ws2_32.lib")
int main() {
  WSADATA wsa; WSAStartup(0x202, &wsa);
  auto table = ((INIT_SECURITY_INTERFACE_W)GetProcAddress(LoadLibraryA("secur32.dll"), "InitSecurityInterfaceW"))();
  CredHandle credentials; CtxtHandle context; TimeStamp expiry; SCHANNEL_CRED wanted{ SCHANNEL_CRED_VERSION };
  wchar_t package[] = UNISP_NAME_W, host[] = L"secure.example";
  printf("credentials %lx\n", table->AcquireCredentialsHandleW(0, package, SECPKG_CRED_OUTBOUND, 0, &wanted, 0, 0, &credentials, &expiry));
  addrinfo* found; getaddrinfo("secure.example", "443", 0, &found);
  SOCKET s = socket(AF_INET, SOCK_STREAM, 0);
  printf("connect %d\n", connect(s, found->ai_addr, (int)found->ai_addrlen));
  DWORD flags = ISC_REQ_ALLOCATE_MEMORY | ISC_REQ_STREAM | ISC_REQ_CONFIDENTIALITY, given;
  SecBuffer out{ 0, SECBUFFER_TOKEN, 0 }; SecBufferDesc outs{ SECBUFFER_VERSION, 1, &out };
  auto state = table->InitializeSecurityContextW(&credentials, 0, host, flags, 0, 0, 0, 0, &context, &outs, &given, &expiry);
  printf("hello %lx %d\n", state, out.cbBuffer > 0);
  send(s, (char*)out.pvBuffer, out.cbBuffer, 0); table->FreeContextBuffer(out.pvBuffer);
  static char room[40000]; int have = 0;
  while (state == SEC_I_CONTINUE_NEEDED || state == SEC_E_INCOMPLETE_MESSAGE) {
    int n = recv(s, room + have, 3, 0); if (n <= 0) break; have += n;
    SecBuffer in[2] = { { (DWORD)have, SECBUFFER_TOKEN, room }, { 0, SECBUFFER_EMPTY, 0 } }; SecBufferDesc ins{ SECBUFFER_VERSION, 2, in };
    out = { 0, SECBUFFER_TOKEN, 0 };
    state = table->InitializeSecurityContextW(&credentials, &context, host, flags, 0, 0, &ins, 0, 0, &outs, &given, &expiry);
  }
  SecPkgContext_StreamSizes sizes{}; table->QueryContextAttributesW(&context, SECPKG_ATTR_STREAM_SIZES, &sizes);
  PCCERT_CONTEXT certificate = 0; table->QueryContextAttributesW(&context, SECPKG_ATTR_REMOTE_CERT_CONTEXT, &certificate);
  printf("ready %lx certificate %d\n", state, certificate && certificate->cbCertEncoded > 100);
  std::string ask = "GET /hello HTTP/1.1\r\nHost: secure.example\r\nConnection: close\r\n\r\n", whole(sizes.cbHeader, 0); whole += ask + std::string(sizes.cbTrailer, 0);
  SecBuffer message[4] = { { sizes.cbHeader, SECBUFFER_STREAM_HEADER, &whole[0] }, { (DWORD)ask.size(), SECBUFFER_DATA, &whole[sizes.cbHeader] }, { sizes.cbTrailer, SECBUFFER_STREAM_TRAILER, &whole[sizes.cbHeader + ask.size()] }, { 0, SECBUFFER_EMPTY, 0 } };
  SecBufferDesc messages{ SECBUFFER_VERSION, 4, message };
  printf("sealed %lx\n", table->EncryptMessage(&context, 0, &messages, 0));
  send(s, whole.data(), (int)whole.size(), 0);
  have = 0; std::string answer;
  for (;;) {
    SecBuffer part[4] = { { (DWORD)have, SECBUFFER_DATA, room }, {}, {}, {} }; SecBufferDesc parts{ SECBUFFER_VERSION, 4, part };
    auto opened = have ? table->DecryptMessage(&context, &parts, 0, 0) : SEC_E_INCOMPLETE_MESSAGE;
    if (opened == SEC_E_OK) { answer.append((char*)part[1].pvBuffer, part[1].cbBuffer); DWORD rest = part[3].BufferType == SECBUFFER_EXTRA ? part[3].cbBuffer : 0; memmove(room, part[3].pvBuffer, rest); have = rest; continue; }
    if (opened != SEC_E_INCOMPLETE_MESSAGE) { printf("opened %lx\n", opened); break; }
    int n = recv(s, room + have, 700, 0); if (n <= 0) break; have += n;
  }
  printf("answer %.12s\n", answer.c_str());
}
