#include "guard.h"
static BYTE key[] = {6,2,0,0,0,36,0,0,82,83,65,49,0,4,0,0,1,0,1,0,53,139,211,50,115,222,180,10,243,103,1,29,15,126,113,92,144,130,86,109,44,201,180,69,61,32,145,236,207,25,68,176,236,53,75,88,14,121,25,102,135,23,141,98,20,170,37,14,18,93,246,98,90,238,120,125,154,87,61,164,83,165,117,190,20,181,129,223,236,141,118,198,56,119,227,54,194,129,53,124,236,220,168,236,27,27,184,92,160,69,147,155,147,143,187,57,188,194,14,89,25,176,167,19,7,81,88,110,202,109,211,171,131,53,154,153,83,166,31,172,94,7,213,86,121,183,39,181};
static BYTE with_md5[] = {197,219,76,10,116,205,242,162,122,188,193,142,208,164,166,104,87,92,169,80,215,37,254,220,247,239,82,29,201,108,106,66,38,149,104,153,34,201,171,237,73,197,244,121,48,210,98,209,123,232,66,83,221,96,184,82,230,173,246,220,20,158,12,32,139,31,252,70,83,212,121,92,174,88,175,100,71,62,25,253,57,106,125,102,83,54,48,196,227,146,114,246,165,164,80,197,56,35,137,103,137,167,107,18,241,218,215,102,15,40,142,95,143,229,78,97,177,152,91,53,23,30,114,32,219,27,228,151};
static BYTE with_sha[] = {209,75,43,223,189,176,94,182,25,15,229,163,24,244,237,83,21,56,241,206,120,207,58,92,60,161,55,95,36,213,253,252,126,54,38,136,168,4,150,52,77,143,197,18,124,139,207,18,204,134,212,231,253,71,19,218,222,219,254,193,214,56,155,35,202,22,45,181,89,143,184,12,56,107,166,5,141,45,160,91,124,12,44,203,36,130,44,56,25,11,49,232,211,24,142,240,115,45,197,118,174,88,94,236,79,146,5,139,14,44,71,231,10,95,29,30,148,224,72,196,92,211,246,28,190,113,88,33};
static int check(HCRYPTPROV provider, HCRYPTKEY reader, ALG_ID kind, BYTE *signature, const char *text) {
    HCRYPTHASH hash = 0;
    CryptCreateHash(provider, kind, 0, 0, &hash);
    CryptHashData(hash, (const BYTE *)text, lstrlenA(text), 0);
    SetLastError(0);
    int fine = CryptVerifySignatureA(hash, signature, 128, reader, 0, 0);
    if (!fine) fine = GetLastError() == (DWORD)NTE_BAD_SIGNATURE ? -1 : -2;
    CryptDestroyHash(hash);
    return fine;
}
int main(int count, char **words) {
    if (!on_fake_pc()) return 1;
    HCRYPTPROV provider = 0; HCRYPTKEY reader = 0;
    CryptAcquireContextA(&provider, 0, 0, PROV_RSA_AES, CRYPT_VERIFYCONTEXT);
    CryptImportKey(provider, key, sizeof key, 0, 0, &reader);
    say("md5 %d %d\n", check(provider, reader, CALG_MD5, with_md5, "harmless text"), check(provider, reader, CALG_MD5, with_md5, "harmless texT"));
    say("sha256 %d %d\n", check(provider, reader, CALG_SHA_256, with_sha, "harmless text"), check(provider, reader, CALG_SHA_256, with_md5, "harmless text"));
    return 0;
}
