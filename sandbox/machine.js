import { parsePe } from "../core/pe.js";
import { toLatin1 } from "../core/bytes.js";
import { APIS, dllOf, fillData, argumentsOf, fillStreamData, isStreamData, learnMember } from "./winapi.js";
import { READY, adapted, adapterCode, asksLetter, letterCode } from "./adapters.js";
import { RUNTIME_NAMES } from "./runtime-names.js";
import { SIGNATURES } from "./signatures.js";
import { CORRECTED, COUNTS, FAILS } from "./tables.js";
import { REPLY, isDecoyText } from "./pc.js";
import { needsAdmin } from "./versions.js";
import { LAST_PLACES, lastHandlers, capture, describeFault, raise } from "./exceptions.js";
import { findDivision, guessArguments } from "./x86.js";
import { finishString, skipRounds } from "./loops.js";
import { exportOf, fillTls, findLibrary, mapLibrary, startLibraries, tlsCallbacks } from "./libraries.js";
import { Family } from "./processes.js";
import { ordinalName } from "./ordinals.js";
import { Translator, prepareEngine } from "./translate.js";

const PAGE = 0x1000;
const align = (n, to = PAGE) => Math.ceil(n / to) * to;
const LAYOUT = {
  true: { modules: 0x7ff800000000, extra: 0x7ff900000000, heap: 0x20000000000, stack: 0x5000000000, teb: 0x4000000000, reserve: 0x30000000000 },
  false: { modules: 0x70000000, extra: 0x7a000000, heap: 0x30000000, stack: 0x68000000, teb: 0x7fe00000, reserve: 0 },
};
const MODULE_SIZE = 0x40000;
const MODULE_ROOM = 160;
const STUB_START = 0x20000, RETURN_PLACE = 0x3ffe0, TICKS = 0x2a;
const FRAME_START = [0x8b, 0xff, 0x55, 0x8b, 0xec], ENTRANCE = [...FRAME_START, 0x83, 0xec, 0x10], ENTRANCE_64 = [0x48, 0x89, 0x5c, 0x24, 8, 0x48, 0x89, 0x74, 0x24, 0x10, 0x57, 0x48, 0x83, 0xec, 0x20];
const PUSHED = new Map([[5, 0], [8, 0x10]]), PUSHED_64 = new Map([[5, 0], [10, 0], [11, 8], [15, 0x28]]);
const PLAIN_START = 0x400;
const PLAIN_ROOM = 0xc00;
const KEEPS_OUT = new Set(["library", "pages"]);
const PLAIN_CODE = {
  true: {
    GetLastError: [0x65, 0x8b, 4, 0x25, 0x68, 0, 0, 0, 0xc3],
    IsDebuggerPresent: [0x65, 0x48, 0x8b, 4, 0x25, 0x60, 0, 0, 0, 0x0f, 0xb6, 0x40, 2, 0xc3],
    SetLastError: [0x65, 0x89, 0x0c, 0x25, 0x68, 0, 0, 0, 0xc3],
    GetCurrentThreadId: [0x65, 0x8b, 4, 0x25, 0x48, 0, 0, 0, 0xc3],
    GetCurrentProcessId: [0x65, 0x8b, 4, 0x25, 0x40, 0, 0, 0, 0xc3],
    GetCurrentProcess: [0x48, 0x83, 0xc8, 0xff, 0xc3],
    GetCurrentThread: [0x48, 0xc7, 0xc0, 0xfe, 0xff, 0xff, 0xff, 0xc3],
  },
  false: {
    GetLastError: [0x64, 0xa1, 0x34, 0, 0, 0, 0xc3],
    IsDebuggerPresent: [0x64, 0xa1, 0x30, 0, 0, 0, 0x0f, 0xb6, 0x40, 2, 0xc3],
    SetLastError: [0x8b, 0x44, 0x24, 4, 0x64, 0xa3, 0x34, 0, 0, 0, 0xc2, 4, 0],
    GetCurrentThreadId: [0x64, 0xa1, 0x24, 0, 0, 0, 0xc3],
    GetCurrentProcessId: [0x64, 0xa1, 0x20, 0, 0, 0, 0xc3],
    GetCurrentProcess: [0x83, 0xc8, 0xff, 0xc3],
    GetCurrentThread: [0xb8, 0xfe, 0xff, 0xff, 0xff, 0xc3],
  },
};
const QUICK_CODE = {
  true: {
    FlsGetValue: "65c70425680000000000000089c931c081f9c800000073136548a13000000000000000488b84c880180000c3",
    TlsGetValue: "89c983f940732065c7042568000000000000006548a13000000000000000488b84c880140000c3e9",
    EnterCriticalSection: "658b14254800000031c0f0480fb1511074054839d07506ff410c31c0c3e9",
    LeaveCriticalSection: "8b410cffc87f0a31c089410c48894110c389410c31c0c3",
    MultiByteToWideChar: "418d41ff83f808735885c9741583f903741081f9e4040000740881f9e9fd0000753f4d85c0743a4589cb43f64418ff80752f41ffcb75f38b44243085c0741e4439c8721d4c8b5424284589cb430fb64418ff664389445afe41ffcb75ef4489c8c3e9",
    WideCharToMultiByte: "418d41ff83f808736248837c244000755a85c9741583f903741081f9e4040000740881f9e9fd000075414d85c0743c4589cb6643f74458fe80ff752f41ffcb75f18b44243085c0741e4439c8721d4c8b5424284531db66438b04584388041a41ffc34539cb75ef4489c8c3e9",
    _errno: "6548a130000000000000004805801f0000c3",
  },
  false: {
    FlsGetValue: "64c70534000000000000008b4c240431c081f9c8000000730d64a1180000008b848880180000c20400",
    TlsGetValue: "8b4c240483f940731b64c705340000000000000064a1180000008b8488100e0000c20400e9",
    EnterCriticalSection: "8b4c2404648b152400000031c0f00fb1510c740439d07508ff410831c0c20400e9",
    LeaveCriticalSection: "8b4c24048b4108487f0b31c089410889410cc2040089410831c0c20400",
    MultiByteToWideChar: "8b4c24108d41ff83f80873578b44240485c0741383f803740e3de404000074073de9fd0000753c8b54240c85d27434f6440aff80752d4975f68b4c24108b44241885c0741739c8721a568b7424180fb6440aff6689444efe4975f35e8b442410c21800e9",
    WideCharToMultiByte: "837c24200075648b4c24108d41ff83f80873588b44240485c0741383f803740e3de404000074073de9fd0000753d8b54240c85d2743566f7444afe80ff752c4975f48b44241885c0741a3b442410721b568b742418668b044a88040e413b4c241475f25e8b442410c22000e9",
    _errno: "64a11800000005801f0000c3",
  },
};
const MEMORY_CODE = {
  true: {
    memmove: "4889c84989c94929d14d39c172564983f84077334531c94983e80872124e8b140a4e8914094983c1084983e80873ee4983c0087444460fb6140a4688140949ffc149ffc875efc357564889cf4889d64c89c148c1e903f348a54489c183e107f3a45e5fc34d85c07410460fb65402ff46885401ff49ffc875f0c3",
    memset: "574989c94889cf0fb6c249ba0101010101010101490fafc24c89c148c1e903f348ab4489c183e107f3aa4c89c85fc3",
    memcmp: "4531c94d39c17313420fb60409460fb6140a49ffc14429d074e9c331c0c3",
    strlen: "31c0803c0100740548ffc0ebf5c3",
  },
  false: {
    memmove: "56578b7c240c8b7424108b54241489f829f039d0721089d1c1e902f3a589d183e103f3a4eb1085d2740c0fb64c16ff884c17ff4a75f48b44240c5f5ec3",
    memset: "578b7c24080fb644240c69c0010101018b54241089d1c1e902f3ab89d183e103f3aa8b4424085fc3",
    memcmp: "56578b74240c8b7c24108b4c241485c9740f0fb6060fb61746474929d074efeb0231c05f5ec3",
    strlen: "8b4c240431c0803c0100740340ebf7c3",
  },
};
const STACK_SIZE = 0x100000;
const THREAD_ROOM = 48;
const SHARED_DATA = 0x7ffe0000;
const MEMORY_LIMIT = 768 * 1024 * 1024;
const BLOCKS_PER_CHECK = 32768, CYCLES_PER_BLOCK = 8;
const WAITING_READS = 5000, WAITING_STEPS = 40000;
const SAME_FAULTS = 200;
const THIN_PIECE = 0x1000000;
const BLOCK_LIST = 380;
const GENERAL = { true: ["RAX", "RCX", "RDX", "RBX", "RSP", "RBP", "RSI", "RDI", "R8", "R9", "R10", "R11", "R12", "R13", "R14", "R15", "RIP"], false: ["EAX", "ECX", "EDX", "EBX", "ESP", "EBP", "ESI", "EDI", "EIP"] };
const FEW_CALLS = 4000;
const QUIET_JUMPS = 1500, QUIET_TIME = 20 * 60000;
const ALWAYS_LOADED = ["ntdll.dll", "kernel32.dll", "kernelbase.dll"];
const PLAIN_DLLS = new Set("mscoree.dll d3d9.dll d3d10.dll d3d11.dll d3d12.dll dxgi.dll d2d1.dll dwrite.dll opengl32.dll ddraw.dll dsound.dll dinput8.dll xinput1_3.dll xinput1_4.dll xinput9_1_0.dll msacm32.dll mfplat.dll mf.dll mfreadwrite.dll riched20.dll riched32.dll msftedit.dll amsi.dll fltlib.dll sfc.dll sfc_os.dll wbemcomn.dll taskschd.dll wevtapi.dll virtdisk.dll dbgcore.dll cryptbase.dll cryptsp.dll sspicli.dll rstrtmgr.dll wofutil.dll wldp.dll profapi.dll ntmarta.dll apphelp.dll hid.dll winusb.dll bluetoothapis.dll clbcatq.dll windowscodecs.dll oleacc.dll uiautomationcore.dll authz.dll dhcpcsvc.dll nsi.dll netutils.dll srvcli.dll wkscli.dll mlang.dll msvfw32.dll avifil32.dll cryptnet.dll fwpuclnt.dll icmp.dll wsock32.dll lz32.dll shfolder.dll usp10.dll esent.dll slc.dll tdh.dll duser.dll dui70.dll mspatcha.dll msdelta.dll dbgeng.dll".split(" "));
for (const name of "aadauthhelper aadtb aclui activeds adsldpc advpack aeinv aepic aphostclient appvfilesystemmetadata appvpolicy appxalluserstore appxdeploymentclient archiveint atl audioses authbroker autopilot avrt basesrv batmeter bcd bcp47langs bcp47mrm bdeui bindfltapi biwinrt brokerlib browcli cabapi capauthz cdp cemapi certca certenroll cldapi clipc clusapi cmutil comppkgsup comsvcs contactactivation container coreglobconfig coremessaging coreuicomponents credprovcommoncore cryptdll cryptngc crypttpmeksvc cryptui cryptxml cscapi csrsrv csystemeventsbrokerclient dcomp declaredconfiguration deviceassociation devicecredential devobj devrtl dfscli dhcpcsvc6 diagnosticdatasettings dismapi dmcfgutils dmcmnutils dmenrollengine dmenterprisediagnostics dmiso8601utils dmoleaututils dmpushproxy dmutil dmxmlhelputils dot3api dpapi dpx drvstore dsclient dsparse dsreg dsrole dsuiext dusmapi dwmcore dxva2 eappcfg eappprxy eapputil edgecontent edgehtml edgeiso edpauditapi edputil efscore efsutil efswrt elscore enterpriseresourcemanager eventaggregation faultrep feclient fhsvcctl firewallapi framedynos fveapi fvecerts fveskybackup fwbase fwpolicyiomgr gpapi hal hrtfapo httpapi iassvcs icu ieadvpack ieframe iertutil ifsutil imagehlp inproclogger ipnathlpclient ippcommon ipxlatcfg iscsidsc iscsium isosessioncore iumbase iumsdk joinutil kdstub kerb3961 ksuser ktmw32 l2gpstore loadperf logoncli lsasrv luiapi mapconfiguration maprouter mapsbtsvc mccsengineshared mccspal mdmcommon mdmdiagnostics mdmregistration mfasfsrcsnk mfc42 mfc42u mfcore mfnetcore mfperfhelper mfsensorgroup mftranscode mi microsoft.internal.warppal mimofcodec mispace miutils mmcbase mmdevapi mobilenetworking moshostclient mosstorage mprapi mprmsg mrmcorer msasn1 mscms msctf msdmo msdrm msdtcprx msiso mtxclu naturalauthclient ncaapi nci ncsi nduprov netjoin netlogon netsetupapi netshell networkhelper newdev ngckeyenum ngcrecovery ngcutils ninput nlaapi nrtapi ntasn1 ntdsapi ntshrui odbc32 oledlg omadmapi ondemandbrokerclient onesettingsclient onex opcservices pdh phoneom phoneutil pimstore pkeyhelper policymanager popkeycli print.printsupport.source prntvpt provpackageapidll proximitycommon prxyqry puiapi rasapi32 rasdlg rasman rdpbase rdpserverbase reagent regapi resampledmo resetengine resourcepolicyclient resutils rmclient rtutils rtworkq samcli samlib samsrv scansetting scecli sensorsnativeapi sensorsutilsv2 servicingcommon servicinguapi setupcl shdocvw sndvolsso snmpapi spoolss spp sppc sppcext srmtrace srpapi srumapi ssdpapi sstpcfg staterepository.core sxshared syncutil sysntfy systemeventsbrokerclient tapi32 tbs tetheringclient textinputframework textshaping timebrokerclient timesync tokenbinding tpmcoreprovisioning twinapi twinapi.appcore tzautoupdate ulib umpdc uniplat unistore userdatalanguageutil userdataplatformhelperutil userdatatimeutil userdatatypehelperutil utildll vbsapi vcardparser vdsutil vertdll vid vmbuspipe vssapi vsstrace wcmapi wdi wdscore webauthn webio webservices websocket wer weretw wfdsconmgr wifidisplay wimgapi win32u winbio winbrand wincorlib windows.networking.hostname windows.networking.vpn windows.storage windows.ui.immersive windowsperformancerecordercontrol winlangdb winmsipc winnsi winscard winsqlite3 winsta winsync winuicohabitation wldap32 wmasf wmi wmiclnt wmsgapi wow64 wpprecorderum wscapi wsdapi wsdproviderutil wsmsvc wsnmp32 wtdsensor wuceffects wwanprfl wwapi xmllite xolehlp xpspushlayer xpsservices ztrace_maps".split(" ")) PLAIN_DLLS.add(`${name}.dll`);
const STREAM_LIBRARY = /^msvcp/;
const CRT = /^(?:ucrtbase|vcruntime\d+(?:_\d+)?|msvcr\d+|msvcp\d+(?:_\w+)?|msvcp_win|msvcrt|crtdll)d?\.dll$/;

const signatures = new Map();
const ALSO_EXPORTED = {
  "shfolder.dll": "SHGetFolderPath*",
  "ntdll.dll": "ApiSetQueryApiSetPresence RtlAcquireSRWLockExclusive RtlAcquireSRWLockShared RtlAddVectoredExceptionHandler RtlDecodePointer RtlEncodePointer RtlExitUserThread RtlGetLastWin32Error RtlQueryPerformanceCounter RtlQueryPerformanceFrequency RtlReAllocateHeap RtlReleaseSRWLockExclusive RtlReleaseSRWLockShared RtlRemoveVectoredExceptionHandler RtlSetLastWin32Error RtlSizeHeap RtlTryAcquireSRWLockExclusive RtlWaitOnAddress RtlWakeAddressAll RtlWakeAddressSingle RtlWakeAllConditionVariable RtlWakeConditionVariable VerSetConditionMask _atoi64 _errno _itoa _itoa_s _itow _itow_s _ltoa _ltoa_s _ltow _ltow_s _makepath_s _memicmp _snprintf _snprintf_s _snwprintf _snwprintf_s _splitpath _splitpath_s _strcmpi _stricmp _strlwr _strlwr_s _strnicmp _strupr _strupr_s _swprintf _ultoa _ultow _vscprintf _vscwprintf _vsnprintf _vsnprintf_s _vsnwprintf _vsnwprintf_s _wcsicmp _wcslwr _wcslwr_s _wcsnicmp _wcstoi64 _wcstoui64 _wcsupr _wcsupr_s _wmakepath_s _wsplitpath_s _wtoi _wtoi64 _wtol abs atan atan2 atoi atol bsearch ceil cos fabs floor isalnum isalpha iscntrl isdigit isgraph islower isprint ispunct isspace isupper iswalnum iswalpha iswctype iswdigit iswgraph iswlower iswprint iswspace iswxdigit isxdigit labs log mbstowcs memchr memcmp memcpy memcpy_s memmove memmove_s memset pow qsort qsort_s sin sprintf sprintf_s sqrt sscanf sscanf_s strcat strcat_s strchr strcmp strcpy strcpy_s strcspn strlen strncat strncat_s strncmp strncpy strncpy_s strnlen strpbrk strrchr strspn strstr strtok_s strtol strtoul swprintf swprintf_s swscanf_s tan tolower toupper towlower towupper vsprintf vsprintf_s vswprintf_s wcscat wcscat_s wcschr wcscmp wcscpy wcscpy_s wcscspn wcslen wcsncat wcsncat_s wcsncmp wcsncpy wcsncpy_s wcsnlen wcspbrk wcsrchr wcsspn wcsstr wcstok_s wcstol wcstombs wcstoul",
  "kernel32.dll": "CreateProcessAsUser* OpenProcessToken OpenThreadToken RegCloseKey RegCreateKeyEx* RegDeleteKeyEx* RegDeleteTree* RegDeleteValue* RegEnumKeyEx* RegEnumValue* RegFlushKey RegGetValue* RegLoadKey* RegNotifyChangeKeyValue RegOpenCurrentUser RegOpenKeyEx* RegOpenUserClassesRoot RegQueryInfoKey* RegQueryValueEx* RegSetKeySecurity RegSetValueEx* SetThreadToken timeBeginPeriod timeEndPeriod timeGetTime",
  "kernelbase.dll": "AddAccessAllowedAce AddAccessAllowedAceEx AdjustTokenPrivileges AllocateAndInitializeSid CharLower* CharLowerBuff* CharNext* CharNextExA CharPrev* CharUpper* CharUpperBuff* CheckTokenMembership CommandLineToArgvW CopySid CreateWellKnownSid DuplicateToken DuplicateTokenEx EmptyWorkingSet EnumProcessModules EnumProcessModulesEx EqualSid EventActivityIdControl EventEnabled EventProviderEnabled EventRegister EventSetInformation EventUnregister EventWrite EventWriteString EventWriteTransfer FreeSid GetFileSecurityW GetFileVersionInfo* GetFileVersionInfoSize* GetFileVersionInfoSizeEx* GetKernelObjectSecurity GetLengthSid GetModuleBaseName* GetModuleFileNameEx* GetModuleInformation GetProcessImageFileName* GetProcessMemoryInfo GetSecurityDescriptorDacl GetSecurityDescriptorGroup GetSecurityDescriptorOwner GetSecurityDescriptorSacl GetSidIdentifierAuthority GetSidLengthRequired GetSidSubAuthority GetSidSubAuthorityCount GetTokenInformation GetTraceEnableFlags GetTraceEnableLevel GetTraceLoggerHandle ImpersonateLoggedOnUser ImpersonateSelf InitializeAcl InitializeSecurityDescriptor IsCharAlpha* IsCharAlphaNumeric* IsCharLower* IsCharUpper* IsValidAcl IsValidSecurityDescriptor IsValidSid IsWellKnownSid LoadString* PathAddBackslash* PathAddExtension* PathAppend* PathCanonicalize* PathCchAddBackslash PathCchAppend PathCchAppendEx PathCchCanonicalize PathCchCanonicalizeEx PathCchCombine PathCchCombineEx PathCchRemoveExtension PathCchRemoveFileSpec PathCchSkipRoot PathCombine* PathFileExists* PathFindExtension* PathFindFileName* PathGetArgs* PathIsRelative* PathIsUNC* PathIsURL* PathMatchSpec* PathQuoteSpaces* PathRemoveBackslash* PathRemoveExtension* PathRemoveFileSpec* PathRenameExtension* PathStripPath* PathUnquoteSpaces* RegDeleteKeyValue* RegSetKeyValue* RegisterTraceGuidsW RevertToSelf SetFileSecurityW SetKernelObjectSecurity SetSecurityDescriptorDacl SetSecurityDescriptorGroup SetSecurityDescriptorOwner SetSecurityDescriptorSacl SetTokenInformation StrChr* StrCmpC* StrCmpIW StrCmpLogicalW StrCmpN* StrCmpNI* StrCmpW StrDup* StrRChr* StrStr* StrStrI* StrToInt* StrToIntEx* StrTrim* TraceEvent TraceMessage UnregisterTraceGuids UrlEscape* VerQueryValue* WilFailureNotifyWatchers __wgetmainargs _amsg_exit _c_exit _cexit _exit _initterm _initterm_e _onexit _purecall _time64 atexit exit time wprintf",
  "combase.dll": "CLSIDFromProgID CLSIDFromString CoAddRefServerProcess CoCreateGuid CoCreateInstance CoCreateInstanceEx CoDisableCallCancellation CoEnableCallCancellation CoFreeUnusedLibraries CoGetClassObject CoGetMalloc CoInitializeEx CoInitializeSecurity CoRegisterClassObject CoReleaseServerProcess CoRevokeClassObject CoSetProxyBlanket CoTaskMemAlloc CoTaskMemFree CoTaskMemRealloc CoUninitialize CreateStreamOnHGlobal GetErrorInfo GetHGlobalFromStream IIDFromString ProgIDFromCLSID PropVariantClear SetErrorInfo StringFromCLSID StringFromGUID2 StringFromIID",
};
const eachName = (table, use) => { for (const [key, list] of Object.entries(table)) for (const raw of list.split(" ")) for (const name of raw.endsWith("*") ? [`${raw.slice(0, -1)}A`, `${raw.slice(0, -1)}W`] : [raw]) use(name, key); };
const REFUSED = { h: 0x80004001, n: 0xc0000002, w: 120, r: 1764, c: 19, z: 0 }, refusals = new Map(), otherCounts = new Map();
eachName(FAILS, (name, kind) => refusals.set(name, REFUSED[kind]));
eachName(COUNTS, (name, count) => otherCounts.set(name, Number(count)));
const alsoExported = (dll) => (ALSO_EXPORTED[dll] ?? "").split(" ").filter(Boolean).flatMap((name) => (name.endsWith("*") ? [`${name.slice(0, -1)}A`, `${name.slice(0, -1)}W`] : [name]));
const moduleNames = new Map();
for (const [dll, groups] of Object.entries(SIGNATURES)) {
  const names = [];
  for (const [count, list] of Object.entries(groups)) {
    for (const raw of list.split(" ")) {
      for (const name of raw.endsWith("*") ? [raw.slice(0, -1) + "A", raw.slice(0, -1) + "W"] : [raw]) {
        names.push(name);
        if (!signatures.has(name)) signatures.set(name, Number(count));
      }
    }
  }
  moduleNames.set(dll, names);
}
for (const [name, count] of Object.entries(CORRECTED)) signatures.set(name, count);
for (const name of Object.keys(APIS)) {
  const dll = dllOf(name);
  if (!moduleNames.has(dll)) moduleNames.set(dll, []);
  moduleNames.get(dll).push(name);
}

const BLOCK_LIMIT = [0x41, null, 0x41, 0x80, 4, 0x20, 4, 0x41, 0xff, 0xff, 1, 0x71];
const LOAD_BYTE = [0x20, 4, 0x41, 0x80, 5, 0x6a, 0x22, 1, 0x20, 2, 0x2d, 0, 2, 0x41, 2, 0x74, 0x6a, 0x20, 2, 0x28, 2, 4, 0x20, 2, 0x2d, 0, 3, 0x41, 2, 0x74, 0x20, 1, 0x6a, 0x28, 2, 0, 0x6a, 0x2d, 0, 0, 0x36, 2, 0, 0x20, 2, 0x41, 8, 0x6a, 0x21, 1, 0x0c, null, 0x0b];
const UNFINISHED = [0x20, 4, 0x41, null, 4, 0x36, 2, null, 0x20, 4, 0x41, 0xb1, 0xf2, 0];
const LOADS = [[0x2c, 0], [0x2f, 1], [0x2e, 1]];
let prepared = null;

const indexOfCode = (source, wanted, from = 0) => {
  search: for (let i = from; i <= source.length - wanted.length; i++) {
    if (source[i] !== wanted[0] || source[i + 2] !== wanted[2]) continue;
    for (let n = 1; n < wanted.length; n++) if (wanted[n] !== null && source[i + n] !== wanted[n]) continue search;
    return i;
  }
  return -1;
};
const readSize = (source, at) => { let value = 0, shift = 0, byte; do { byte = source[at++]; value += (byte & 127) * 2 ** shift; shift += 7; } while (byte & 128); return { value, at }; };
const writeSize = (value) => { const out = []; do { const low = value % 128; value = Math.floor(value / 128); out.push(value ? low | 128 : low); } while (value); return out; };

function limitBlocks(source) {
  const at = indexOfCode(source, BLOCK_LIMIT), changed = source.slice();
  for (let i = at; at >= 0 && i < at + 30; i++) if (changed[i] === 0x41 && changed[i + 1] === 0x80 && changed[i + 2] === 4) { changed[i + 1] = 0xa8; changed[i + 2] = 0; }
  return changed;
}
function finishLoads(source) {
  const model = indexOfCode(source, LOAD_BYTE);
  if (model < 0) return source;
  let from = model + LOAD_BYTE.length;
  const swaps = [];
  for (const [kind, alignment] of LOADS) {
    if (indexOfCode(source.subarray(from, from + UNFINISHED.length), UNFINISHED) !== 0) return source;
    let end = from;
    while (source[end] !== 0x0b || source[end - 2] !== 0x0c) end++;
    const code = source.slice(model, model + LOAD_BYTE.length - 1);
    code[37] = kind; code[38] = alignment; code[51] -= swaps.length + 1;
    swaps.push({ from, end, code });
    from = end + 1;
  }
  let at = 8;
  while (source[at] !== 10) { const size = readSize(source, at + 1); at = size.at + size.value; }
  const section = readSize(source, at + 1), count = readSize(source, section.at);
  let place = count.at, body = readSize(source, place);
  while (body.at + body.value <= model) { place = body.at + body.value; body = readSize(source, place); }
  const grown = swaps.reduce((n, s) => n + s.code.length - (s.end - s.from), 0), size = writeSize(body.value + grown);
  const parts = [source.subarray(0, at + 1), writeSize(section.value + grown + size.length - (body.at - place)), source.subarray(section.at, place), size];
  let done = body.at;
  for (const swap of swaps) { parts.push(source.subarray(done, swap.from), swap.code); done = swap.end; }
  parts.push(source.subarray(done));
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let to = 0;
  for (const part of parts) { out.set(part, to); to += part.length; }
  return out;
}

let engineFactory = null;
export async function openUnicorn(factory, { translate = true, ...limits } = {}) {
  engineFactory = factory;
  const original = WebAssembly.instantiate;
  let exports = null;
  WebAssembly.instantiate = async function (source, imports) {
    const bytes = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : source instanceof ArrayBuffer ? new Uint8Array(source) : null;
    if (!bytes) return original.call(WebAssembly, source, imports);
    if (prepared?.length !== bytes.length) prepared = { length: bytes.length, plain: finishLoads(limitBlocks(bytes)), modules: new Map() };
    if (!prepared.modules.has(translate)) {
      const changed = translate ? prepareEngine(prepared.plain) : null;
      prepared.modules.set(translate, { translates: Boolean(changed), module: await WebAssembly.compile(changed ?? prepared.plain) });
    }
    const { module, translates } = prepared.modules.get(translate);
    const instance = await original.call(WebAssembly, module, imports);
    if (translates) exports = instance.exports;
    return { module, instance };
  };
  try {
    const uc = await factory();
    if (exports) uc.translator = new Translator(exports, uc._malloc, limits);
    return uc;
  } finally { WebAssembly.instantiate = original; }
}

function blockCounter(onLimit) {
  const n = [BLOCKS_PER_CHECK & 127 | 128, (BLOCKS_PER_CHECK >> 7) & 127 | 128, BLOCKS_PER_CHECK >> 14];
  const code = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 11, 2, 96, 4, 127, 126, 127, 127, 0, 96, 0, 0, 2, 7, 1, 1, 101, 1, 102, 0, 1, 3, 2, 1, 0, 6, 13, 2, 127, 1, 65, ...n, 11, 127, 1, 65, 0, 11,
    7, 13, 3, 1, 103, 0, 1, 1, 99, 3, 0, 1, 98, 3, 1, 10, 32, 1, 30, 0, 35, 1, 32, 2, 106, 36, 1, 35, 0, 65, 1, 107, 36, 0, 35, 0, 69, 4, 64, 65, ...n, 36, 0, 16, 0, 11, 11);
  return new WebAssembly.Instance(new WebAssembly.Module(code), { e: { f: onLimit } }).exports;
}

class Call {
  constructor(machine, name, thread, cleanup) {
    this.m = machine; this.pc = machine.pc; this.name = name; this.thread = thread; this.cleanup = cleanup;
    this.wide = /W$/.test(name) || /^(?:_?wcs|_w|wmem|fputws|wprintf)/.test(name);
    this.kept = null;
  }
  keep() {
    if (this.kept) return;
    this.exact = Array.from({ length: 12 }, (_, i) => { try { return this.m.exactArgument(i); } catch { return 0n; } });
    this.saved = this.kept = this.exact.map((value) => (this.m.is64 ? Number(BigInt.asIntN(64, value)) : Number(value)));
  }
  n(i) { return this.kept && i < this.kept.length ? this.kept[i] : this.m.argument(i); }
  d(i) { return Number(BigInt.asUintN(32, !this.kept ? this.m.exactArgument(i) : this.kept === this.saved && i < 12 ? this.exact[i] : BigInt(this.n(i)))); }
  big(i) {
    if (this.m.is64 && this.kept && this.kept === this.saved) return this.exact[i];
    if (this.kept) return BigInt.asUintN(64, BigInt(this.kept[i]) + (this.m.is64 ? 0n : BigInt(this.kept[i + 1] ?? 0) << 32n));
    if (!this.m.is64) return this.m.big(this.m.reg("ESP") + 4 * (i + 1));
    return i < 4 ? this.m.regBig(["RCX", "RDX", "R8", "R9"][i]) : this.m.big(this.m.reg("RSP") + 8 * (i + 1));
  }
  long(value) {
    if (this.m.is64) return value;
    this.m.setReg("EDX", Number(BigInt.asUintN(32, value >> 32n)));
    return Number(BigInt.asUintN(32, value));
  }
  f(i, single = false) {
    const bytes = this.m.is64 ? this.m.readRegister(this.m.vectors[i], 16) : this.m.read(this.m.reg("ESP") + 4 + i * (single ? 4 : 8), 8);
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    return single ? view.getFloat32(0, true) : view.getFloat64(0, true);
  }
  real(value, single = false) {
    const bytes = new Uint8Array(16), view = new DataView(bytes.buffer);
    if (this.m.is64) {
      if (single) view.setFloat32(0, value, true); else view.setFloat64(0, value, true);
      this.m.writeVector(this.m.vectors[0], bytes);
      return 0;
    }
    view.setFloat64(0, value, true);
    this.m.write(this.m.floatThunk + 16, bytes.subarray(0, 8));
    this.m.setReg("EIP", this.m.floatThunk);
    return undefined;
  }
  s(i, wide = this.wide) { return this.text(this.n(i), wide); }
  text(address, wide = this.wide) { const value = this.m.string(address, wide); this.m.noteText(value); return value; }
  data(address, size) { return address && size > 0 ? this.m.read(address, Math.min(size, 16 * 1024 * 1024)) : new Uint8Array(); }
  fail(code, value = 0) { this.m.setLastError(code); return value; }
  later(value) { this.m.finish(value ?? 0, this.cleanup); }
  wait(ready, milliseconds, done) {
    const until = milliseconds >= 0xffffffff || milliseconds < 0 ? Infinity : this.m.now() + milliseconds;
    this.thread.waiting = { ready, until, wake: (late) => this.m.finish(done(late) ?? 0, this.cleanup) };
    this.m.yield();
  }
}

export class Machine {
  constructor(uc, bytes, pc, options = {}) {
    this.uc = uc;
    this.pc = pc;
    this.program = options.program ?? pc.useEverydayName();
    this.libraries = new Map();
    this.launchedAs = options.commandLine ?? "";
    this.options = options;
    this.id = options.id ?? 0x1234;
    this.extraArguments = options.arguments ?? "";
    this.tlsImages = [];
    this.startups = [];
    this.pe = parsePe(bytes);
    if (!this.pe) throw new Error("This is not a Windows program that can be read");
    if (this.pe.isDotNet) throw new Error("This is a .NET program. The fake PC cannot run .NET yet.");
    this.bytes = bytes;
    this.is64 = this.pe.is64;
    this.word = this.is64 ? 8 : 4;
    this.at = LAYOUT[this.is64];
    this.world = { locale: "en-US", language: 0x409, clockShift: 0, admin: false, ...options.world };
    this.heapNext = this.at.heap;
    this.regions = [];
    this.mapped = 0;
    this.allocations = new Map();
    this.pageAreas = new Map();
    this.stubs = new Map();
    this.oldRuntime = new Set();
    this.ownTexts = new Set();
    this.names = new Map();
    this.syscalls = [];
    this.handles = new Map();
    this.nextHandle = 0x100;
    this.threads = [];
    this.unpackedRegions = [];
    this.texts = new Set();
    this.textSize = 0;
    this.textBudget = 24 * 1024 * 1024;
    this.asked = new Set();
    this.problems = [];
    this.guarded = null;
    this.state = { tick: 5400000, skipped: 0, heapFree: new Map(), tls: 0, random: 0x1234567, vectored: [], continueHandlers: [], functionTables: [], unhandled: 0, folder: options.folder };
    if (options.variables) { this.state.variables = new Map(options.variables); this.state.variables.names = options.variables.names; }
    this.apiCalls = 0;
    this.blocks = 0;
    this.budget = options.milliseconds ?? 20000;
    this.maxCalls = options.maxCalls ?? Infinity;
    this.patience = Math.max(20000, this.budget * 1.4);
    this.unknown = new Set();
    this.guessed = new Set();
    this.isLibrary = this.pe.isDll;
    this.missingFiles = new Set();
    this.engine = new uc.Unicorn(uc.ARCH_X86, this.is64 ? uc.MODE_64 : uc.MODE_32);
    this.handle = uc.getValue(this.engine.handle_ptr, "*");
    this.scratch = uc._malloc(65536 + 64);
    const reg = (n) => uc["X86_REG_" + n];
    const general = this.is64 ? ["RAX", "RBX", "RCX", "RDX", "RSI", "RDI", "RBP", "RSP", "R8", "R9", "R10", "R11", "R12", "R13", "R14", "R15", "RIP", "RFLAGS"] : ["EAX", "EBX", "ECX", "EDX", "ESI", "EDI", "EBP", "ESP", "EIP", "EFLAGS"];
    this.registers = Object.fromEntries(general.map((n) => [n, reg(n)]));
    this.vectors = Array.from({ length: this.is64 ? 16 : 8 }, (_, i) => reg("XMM" + i));
    this.ip = this.is64 ? "RIP" : "EIP";
    this.sp = this.is64 ? "RSP" : "ESP";
    this.ax = this.is64 ? "RAX" : "EAX";
    this.build();
  }

  get view() {
    const { buffer } = this.uc.HEAPU8;
    if (this.heapView?.buffer !== buffer) this.heapView = new DataView(buffer);
    return this.heapView;
  }
  readRegister(id, size) {
    this.uc._uc_reg_read(this.handle, id, this.scratch);
    return this.uc.HEAPU8.slice(this.scratch, this.scratch + size);
  }
  reg(name) {
    this.uc._uc_reg_read(this.handle, this.registers[name], this.scratch);
    if (!this.is64) return this.view.getUint32(this.scratch, true);
    const { view } = this, low = view.getUint32(this.scratch, true), high = view.getInt32(this.scratch + 4, true);
    return high * 4294967296 + low;
  }
  regBig(name) {
    this.uc._uc_reg_read(this.handle, this.registers[name], this.scratch);
    return this.view.getBigUint64(this.scratch, true);
  }
  setReg(name, value) { this.writeRegister(this.registers[name], value); }
  writeRegister(id, value) {
    if (!this.is64) this.view.setUint32(this.scratch, typeof value === "number" ? value >>> 0 : Number(BigInt.asUintN(32, BigInt(value))), true);
    else if (typeof value === "number" && value >= 0 && value <= Number.MAX_SAFE_INTEGER && Number.isInteger(value)) {
      this.view.setUint32(this.scratch, value >>> 0, true);
      this.view.setUint32(this.scratch + 4, Math.floor(value / 4294967296), true);
    } else this.view.setBigUint64(this.scratch, BigInt.asUintN(64, typeof value === "number" ? BigInt(Math.trunc(value) || 0) : BigInt(value)), true);
    this.uc._uc_reg_write(this.handle, id, this.scratch);
  }
  writeVector(id, bytes) {
    this.uc.HEAPU8.set(bytes, this.scratch);
    this.uc._uc_reg_write(this.handle, id, this.scratch);
  }

  region(address) {
    const last = this.lastRegion;
    if (last && address >= last.start && address < last.end) return last;
    const { regions } = this;
    let low = 0, high = regions.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1, found = regions[middle];
      if (address < found.start) high = middle - 1;
      else if (address >= found.end) low = middle + 1;
      else return (this.lastRegion = found);
    }
    return null;
  }
  tryMap(address, size, kind = "data") {
    const total = align(size);
    if (!(address >= 0) || address % PAGE || total <= 0 || this.mapped + total > MEMORY_LIMIT) return 0;
    const end = address + total;
    if (KEEPS_OUT.has(kind) && address < this.at.modules + MODULE_ROOM * MODULE_SIZE && end > this.at.modules) return 0;
    let place = this.regions.findIndex((r) => r.end > address);
    if (place < 0) place = this.regions.length;
    else if (this.regions[place].start < end) return 0;
    const raw = this.uc._malloc(total + PAGE);
    if (!raw) return 0;
    const host = align(raw);
    this.uc.HEAPU8.fill(0, host, host + total);
    if (this.uc._uc_mem_map_ptr(this.handle, BigInt(address), BigInt(total), 7, host)) { this.uc._free(raw); return 0; }
    this.separateMemory();
    this.regions.splice(place, 0, { start: address, end, host, raw, kind, code: false });
    this.mapped += total;
    return address;
  }
  mapThin(address, size) {
    const end = address + align(size), last = end - THIN_PIECE, shared = address + THIN_PIECE;
    if (![address, shared, last].every((at) => this.tryMap(at, THIN_PIECE, "pages"))) return 0;
    const { host } = this.region(shared);
    for (let at = shared + THIN_PIECE; at < last; at += THIN_PIECE) {
      const stop = Math.min(at + THIN_PIECE, last), place = this.regions.findIndex((r) => r.end > at);
      if (this.regions[place].start < stop || this.uc._uc_mem_map_ptr(this.handle, BigInt(at), BigInt(stop - at), 7, host)) return 0;
      this.separateMemory();
      this.regions.splice(place, 0, { start: at, end: stop, host, raw: 0, kind: "pages", code: false });
    }
    return address;
  }
  map(address, size, kind) {
    if (!this.tryMap(address, size, kind) && address) throw new Error("This program needs more memory than the fake PC has");
    return address;
  }
  unmap(address) {
    const place = this.regions.findIndex((r) => r.start === address);
    if (place < 0) return false;
    const region = this.regions[place];
    this.collectRegion(region);
    this.uc._uc_mem_unmap(this.handle, BigInt(region.start), BigInt(region.end - region.start));
    if (region.raw) { this.uc._free(region.raw); this.mapped -= region.end - region.start; }
    this.regions.splice(place, 1);
    this.lastRegion = null;
    return true;
  }
  protect(address, size, permissions) {
    const failed = this.uc._uc_mem_protect(this.handle, BigInt(address - (address % PAGE)), BigInt(align(size + (address % PAGE))), permissions);
    this.separateMemory();
    return !failed;
  }
  separateMemory() {
    const words = new Uint32Array(this.uc.HEAPU8.buffer);
    for (let at = words[(this.handle + BLOCK_LIST) >> 2], n = 0; at && n < 65536; at = words[(at >> 2) + 6], n++) {
      const [, host, , used, most] = words.subarray(at >> 2, (at >> 2) + 5);
      if (!host || host % PAGE || used % PAGE || used > most) return;
      words[(at >> 2) + 2] = host;
    }
  }

  locate(address, size) {
    const region = this.region(address);
    if (!region || address + size > region.end) throw new Error("bad guest read");
    return region.host + (address - region.start);
  }
  read(address, size) {
    if (!(size > 0)) return new Uint8Array();
    const region = this.region(address);
    if (!region) throw this.badMemory("read", address);
    if (address + size <= region.end) { const at = region.host + (address - region.start); return this.uc.HEAPU8.slice(at, at + size); }
    if (size > MEMORY_LIMIT) throw this.badMemory("read", region.end);
    const out = new Uint8Array(size);
    for (let done = 0; done < size;) {
      const next = this.region(address + done);
      if (!next) throw this.badMemory("read", address + done);
      const part = Math.min(size - done, next.end - address - done), at = next.host + (address + done - next.start);
      out.set(this.uc.HEAPU8.subarray(at, at + part), done);
      done += part;
    }
    return out;
  }
  tryRead(address, size) {
    const region = this.region(address);
    if (!region) return new Uint8Array();
    return this.read(address, Math.min(size, region.end - address));
  }
  badMemory(kind, address) {
    this.badAccess = { type: kind === "read" ? 19 : 20, address };
    return new Error(`bad guest ${kind}`);
  }
  write(address, data) {
    for (let done = 0; done < data.length;) {
      const region = this.region(address + done);
      if (!region) throw this.badMemory("write", address + done);
      const part = Math.min(data.length - done, region.end - address - done), piece = part === data.length ? data : data.subarray(done, done + part);
      if (!region.code) this.uc.HEAPU8.set(piece, region.host + (address + done - region.start));
      else if (!this.uc.translator?.write(BigInt(address + done), piece)) {
        for (let n = 0; n < part; n += 65536) {
          const chunk = piece.subarray(n, n + 65536);
          this.uc.HEAPU8.set(chunk, this.scratch);
          this.uc._uc_mem_write(this.handle, BigInt(address + done + n), this.scratch, BigInt(chunk.length));
        }
      }
      done += part;
    }
  }
  u8(address) { const region = this.region(address); if (!region) throw this.badMemory("read", address); return this.uc.HEAPU8[region.host + (address - region.start)]; }
  small(address, size) {
    const region = this.region(address);
    if (!region) throw this.badMemory("read", address);
    if (address + size <= region.end) return region.host + (address - region.start);
    this.uc.HEAPU8.set(this.read(address, size), this.scratch);
    return this.scratch;
  }
  u16(address) { return this.view.getUint16(this.small(address, 2), true); }
  u32(address) { return this.view.getUint32(this.small(address, 4), true); }
  big(address) { return this.view.getBigUint64(this.small(address, 8), true); }
  ptr(address) {
    const at = this.small(address, this.word), { view } = this;
    return this.is64 ? view.getInt32(at + 4, true) * 4294967296 + view.getUint32(at, true) : view.getUint32(at, true);
  }
  put16(address, value) { this.write(address, Uint8Array.of(value & 255, (value >> 8) & 255)); }
  put32(address, value) {
    const n = Number(BigInt.asUintN(32, BigInt(Math.trunc(Number(value)) || 0)));
    this.write(address, Uint8Array.of(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24));
  }
  put64(address, value) {
    const out = new Uint8Array(8);
    new DataView(out.buffer).setBigUint64(0, BigInt.asUintN(64, typeof value === "number" ? BigInt(Math.trunc(value) || 0) : BigInt(value)), true);
    this.write(address, out);
  }
  putPtr(address, value) { if (this.is64) this.put64(address, value); else this.put32(address, value); }

  string(address, wide, limit = 32768) {
    if (!address) return "";
    if (address > 0 && address < 0x10000) return "#" + address;
    const step = wide ? 2 : 1, parts = [];
    let left = limit * step, from = address;
    while (left > 0) {
      const region = this.region(from);
      if (!region) break;
      const at = region.host + (from - region.start), size = Math.min(region.end - from, left, 4096), heap = this.uc.HEAPU8;
      let end = -1;
      if (!wide) { const zero = heap.indexOf(0, at); if (zero >= 0 && zero < at + size) end = zero - at; } else for (let i = 0; i + 1 < size; i += 2) if (!heap[at + i] && !heap[at + i + 1]) { end = i; break; }
      parts.push(heap.slice(at, at + (end < 0 ? size : end)));
      if (end >= 0) break;
      from += size;
      left -= size;
    }
    if (parts.length === 1) return decodeText(parts[0], wide);
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) { all.set(part, at); at += part.length; }
    return decodeText(all, wide);
  }
  bytesUntil(address, limit = 1 << 24) {
    const parts = [];
    let from = address, left = limit;
    while (left > 0) {
      const region = this.region(from);
      if (!region) { if (parts.length) break; throw this.badMemory("read", from); }
      const at = region.host + (from - region.start), size = Math.min(region.end - from, left), window = this.uc.HEAPU8.subarray(at, at + size), end = window.indexOf(0);
      if (!parts.length && end >= 0) return window.slice(0, end);
      parts.push(window.slice(0, end < 0 ? size : end));
      if (end >= 0) break;
      from += size;
      left -= size;
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  }
  encode(value, wide, end = true) {
    const source = end ? value + "\0" : value;
    if (!wide) return new TextEncoder().encode(source);
    const out = new Uint8Array(source.length * 2);
    for (let i = 0; i < source.length; i++) { out[i * 2] = source.charCodeAt(i) & 255; out[i * 2 + 1] = source.charCodeAt(i) >> 8; }
    return out;
  }
  putString(address, value, wide) { this.write(address, this.encode(value, wide)); }

  alloc(size) {
    if (!(size >= 0) || size > 0x20000000) return 0;
    const total = Math.max(16, align(size, 16));
    const free = this.state.heapFree.get(total)?.pop();
    if (free) {
      if (total >= 32 && total <= 1048576 && this.textBudget > 0) this.collectBytes(this.read(free, Math.min(size, total)));
      this.write(free, new Uint8Array(total));
      this.allocations.set(free, size);
      return free;
    }
    if (!this.arena || this.arena.next + total > this.arena.end) {
      const arenaSize = Math.max(0x100000, align(total));
      const base = this.tryMap(this.heapNext, arenaSize, "heap");
      if (!base) return 0;
      this.arena = { next: base, end: base + arenaSize };
      this.heapNext += align(arenaSize, 0x10000) + 0x10000;
    }
    const address = this.arena.next;
    this.arena.next += total;
    this.allocations.set(address, size);
    return address;
  }
  free(address) {
    const size = this.allocations.get(address);
    if (size === undefined || this.pageAreas.has(address)) return;
    this.allocations.delete(address);
    const total = Math.max(16, align(size, 16));
    if (!this.state.heapFree.has(total)) this.state.heapFree.set(total, []);
    this.state.heapFree.get(total).push(address);
  }
  pages(size, wanted = 0, kind = "pages") {
    const start = wanted ? wanted - (wanted % PAGE) : this.heapNext;
    const total = wanted ? align(wanted + size) - start : align(size);
    if (!this.tryMap(start, total, kind)) return 0;
    if (!wanted) this.heapNext += align(size, 0x10000) + 0x10000;
    this.pageAreas.set(start, total);
    return start;
  }
  newString(value, wide) {
    const data = this.encode(value, wide), address = this.alloc(data.length);
    if (address) this.write(address, data);
    return address;
  }
  alloca(data) {
    let at = this.reg(this.sp) - data.length;
    at -= at % 16;
    this.write(at, data);
    this.setReg(this.sp, at);
    return at;
  }
  open(object) {
    const handle = this.nextHandle;
    this.nextHandle += 4;
    this.handles.set(handle, object);
    return handle;
  }

  now() { return this.state.tick + this.state.skipped + this.blocks / 20000; }
  passTime(milliseconds) { this.state.skipped += milliseconds; }
  askTime() {
    const state = this.state;
    state.timeAsks = this.apiCalls - (state.lastTimeAsk ?? 0) <= 3 ? (state.timeAsks ?? 0) + 1 : 0;
    state.lastTimeAsk = this.apiCalls;
    this.passTime(state.timeAsks > 200 ? 15 : 0.02);
    return this.now();
  }
  get isAdmin() { return Boolean(this.world.admin || (this.state.admin ??= needsAdmin(this))); }
  get isWow() { return !this.is64 && !this.world.windows; }
  get wantsOldWindows() { return !this.world.windows && this.headerView.getUint16(this.headerView.getUint32(60, true) + 72, true) < 6 && this.apiCalls < FEW_CALLS && this.asked.has("version"); }
  get wantsService() { return this.asked.has("service") && !this.state.service; }
  get wantsAdmin() { return !this.isAdmin && (this.family?.machines ?? [this]).some((m) => m.asked.has("admin")); }
  lastErrorPlace() { return this.current.teb + (this.is64 ? 0x68 : 0x34); }
  setLastError(code) { this.state.lastError = code; if (this.current) this.put32(this.lastErrorPlace(), code); }
  lastError() { return this.u32(this.lastErrorPlace()); }

  build() {
    this.loadImage();
    if (this.directory(9)) { this.tlsImages.push(this.image); const place = this.ptr(this.base + this.directory(9) + this.word * 2); if (place) this.put32(place, 0); }
    this.buildModules();
    this.buildProcess();
    this.linkImports();
    this.addHooks();
  }

  hook(type, callback, signature, begin = 1, end = 0, instruction = 0) {
    const { uc } = this, slot = uc._malloc(4), extra = uc._malloc(8);
    uc.setValue(extra, instruction, "i32");
    const pointer = uc.addFunction(callback, signature);
    const failed = uc.ccall("uc_hook_add", "number", ["pointer", "pointer", "number", "pointer", "pointer", "number", "number", "pointer"], [this.handle, slot, type, pointer, 0, BigInt(begin), BigInt(end), extra]);
    uc._free(slot); uc._free(extra);
    return !failed;
  }

  addHooks() {
    const { uc, engine } = this;
    const halt = () => uc._uc_emu_stop(this.handle);
    this.counter = blockCounter(() => { this.blocks += BLOCKS_PER_CHECK; this.expired = true; halt(); });
    this.hook(uc.HOOK_BLOCK, this.counter.g, "vijii");
    if (uc.translator) uc.translator.counts = { c: this.counter.c, b: this.counter.b };
    const trap = (_, address) => { this.trapped = Number(address); halt(); };
    this.hook(uc.HOOK_CODE, trap, "vijii", this.at.modules, this.plainAt - 1);
    this.hook(uc.HOOK_CODE, trap, "vijii", this.plainAt + PLAIN_ROOM, this.at.modules + MODULE_ROOM * MODULE_SIZE - 1);
    this.hook(uc.HOOK_CODE, trap, "vijii", this.at.extra, this.at.extra + 0xfffff);
    this.hook(uc.HOOK_MEM_INVALID, (_, type, address) => { this.badAccess = { type, address: Number(address) }; return 0; }, "iiijiji");
    this.hook(uc.HOOK_INTR, (_, number) => { this.interrupt = number; halt(); }, "viii");
    this.hook(uc.HOOK_EDGE_GENERATED, (_, block) => this.newBlock(block), "viiii");
    this.hook(uc.HOOK_INSN, () => { this.cpuid(); return 1; }, "iii", 1, 0, uc.X86_INS_CPUID);
    const clock = () => { this.readClock(); return 1; };
    this.hook(uc.HOOK_INSN, clock, "iii", 1, 0, uc.X86_INS_RDTSC);
    this.hook(uc.HOOK_INSN, clock, "iii", 1, 0, uc.X86_INS_RDTSCP);
    this.hook(uc.HOOK_INSN, (_, port) => {
      if ((this.reg(this.ax) & 0xffffffff) === 0x564d5868) this.pc.log("evasion", "Checked if it runs inside a virtual machine", "VMware port", 1);
      this.privileged = true;
      halt();
      return 0;
    }, "iiiii", 1, 0, uc.X86_INS_IN ?? 218);
    if (this.is64) this.hook(uc.HOOK_INSN, () => { this.directCall = true; halt(); }, "vii", 1, 0, uc.X86_INS_SYSCALL);
    engine.hooked = true;
  }

  cpuid() {
    const [a, b, c, d] = this.is64 ? ["RAX", "RBX", "RCX", "RDX"] : ["EAX", "EBX", "ECX", "EDX"];
    const leaf = this.reg(a) >>> 0, words = (text) => { const v = new DataView(new TextEncoder().encode(text.padEnd(16, "\0")).buffer); return [0, 4, 8, 12].map((i) => v.getUint32(i, true)); };
    let out = [0, 0, 0, 0];
    if (leaf === 0) out = [0x16, 0x756e6547, 0x6c65746e, 0x49656e69];
    else if (leaf === 1) out = [0x90672, 0x100800, 0x2d82203, 0x78bfbff];
    else if (leaf === 2) out = [0xff0a01, 0, 0, 0];
    else if (leaf === 4) { const kind = this.reg(c) >>> 0; out = kind < 3 ? [0x1c004121 + kind, 0x2c0003f, 0x3f, 0] : [0, 0, 0, 0]; } else if (leaf === 0x16) out = [3600, 4900, 100, 0];
    else if (leaf === 0x40000000 || leaf === 0x40000010) { this.pc.log("evasion", "Checked if it runs inside a virtual machine", "CPU information", 1); this.asked.add("machine"); } else if (leaf === 0x80000000) out = [0x80000008, 0, 0, 0];
    else if (leaf === 0x80000001) out = [0, 0, 1, 0x2c100800];
    else if (leaf >= 0x80000002 && leaf <= 0x80000004) out = words(["12th Gen Intel(R", ") Core(TM) i7-12", "700K"][leaf - 0x80000002]);
    else if (leaf === 0x80000006) out = [0, 0, 0x5007040, 0];
    else if (leaf === 0x80000008) out = [0x3027, 0, 0, 0];
    [a, b, c, d].forEach((name, i) => this.setReg(name, out[i]));
    this.clockSteps = (this.clockSteps ?? 0) + 120;
  }
  readClock() {
    const { tick, skipped } = this.state, place = `${this.reg(this.ip)} ${this.apiCalls}`;
    this.clockReads = place === this.clockPlace ? this.clockReads + 1 : 0;
    this.clockPlace = place;
    this.clockSteps = (this.clockSteps ?? 0) + (this.clockReads > WAITING_READS ? WAITING_STEPS : 36);
    const value = BigInt(Math.floor((tick + skipped) * 3600000)) + BigInt(this.blocks * CYCLES_PER_BLOCK + this.clockSteps);
    this.setReg(this.is64 ? "RAX" : "EAX", Number(value & 0xffffffffn));
    this.setReg(this.is64 ? "RDX" : "EDX", Number((value >> 32n) & 0xffffffffn));
  }

  newBlock(block) {
    const { view } = this, address = view.getUint32(block, true) + view.getUint32(block + 4, true) * 4294967296;
    const region = this.region(address);
    if (!region || region.kind === "module") return;
    region.code = true;
    if (region.kind === "library") return;
    if (region.kind === "image") {
      if (this.imageChanged) return;
      const rva = address - this.base, section = this.sectionAt(rva);
      const now = this.tryRead(address, 12);
      if (!section || !this.differs(rva, now, section)) return;
      this.changedBlocks = (this.changedBlocks ?? 0) + 1;
      if (this.changedBlocks >= 24) { this.imageChanged = true; this.keepUnpacked("image", address); }
      return;
    }
    const code = this.tryRead(address, REPLY.length);
    if (code[0] === 95 && String.fromCharCode(...code) === REPLY) {
      this.pc.log("remote-code", "Ran code that it received from the internet", "It put what a server sent into memory and started it.", 3);
      this.ranReply = true;
      this.uc._uc_emu_stop(this.handle);
      return;
    }
    region.blocks = (region.blocks ?? 0) + 1;
    if (region.blocks === 24 && !region.compiler) this.keepUnpacked("memory", address);
  }
  sectionAt(rva) { return this.pe.sections.find((s) => rva >= s.rva && rva < s.rva + Math.max(s.virtualSize, s.rawSize)); }
  differs(rva, now, section) {
    const from = section.raw + rva - section.rva;
    for (let i = 0; i < now.length; i++) {
      const inside = rva + i - section.rva < section.rawSize && from + i < this.bytes.length;
      if (now[i] !== (inside ? this.bytes[from + i] : 0)) return true;
    }
    return false;
  }
  keepUnpacked(kind, address) {
    const region = this.region(address);
    if (!region || this.unpackedRegions.some((r) => r.kind === kind && r.address === region.start)) return;
    let bytes, start = region.start;
    if (kind === "image") {
      const section = this.sectionAt(address - this.base);
      start = this.base + section.rva;
      bytes = this.tryRead(start, Math.min(align(Math.max(section.virtualSize, section.rawSize)), 32 * 1024 * 1024));
    } else bytes = this.tryRead(start, Math.min(region.end - start, 32 * 1024 * 1024));
    let last = bytes.length;
    while (last && !bytes[last - 1]) last--;
    if (last < 512) return;
    this.unpackedRegions.push({ kind, address: start, bytes: bytes.subarray(0, last) });
    this.pc.log("unpacked", "Unpacked hidden code in memory and ran it", `${Math.max(1, Math.round(last / 1024))} KB. Protected and compressed programs also do this.`, 1);
  }
  keepRemote(name, data) {
    if (data.length < 64) return;
    const last = this.unpackedRegions.findLast((r) => r.kind === "remote" && r.name === name);
    if (last && last.bytes.length + data.length < 32 * 1024 * 1024) {
      const all = new Uint8Array(last.bytes.length + data.length);
      all.set(last.bytes); all.set(data, last.bytes.length);
      last.bytes = all;
    } else this.unpackedRegions.push({ kind: "remote", name, address: 0, bytes: data });
    this.collectBytes(data);
  }
  get unpacked() {
    let best = null;
    for (const region of this.unpackedRegions) if (!best || region.bytes.length > best.length) best = region.bytes;
    return best;
  }

  loadImage() {
    const { pe, bytes } = this;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const header = view.getUint32(60, true), optional = header + 24;
    this.base = pe.imageBase;
    this.entry = view.getUint32(optional + 16, true);
    this.imageSize = align(view.getUint32(optional + 56, true));
    if (!this.imageSize || this.imageSize > 0x20000000 || !this.base) throw new Error("The program has a damaged header");
    this.map(this.base, this.imageSize, "image");
    this.write(this.base, bytes.subarray(0, Math.min(view.getUint32(optional + 60, true), bytes.length, this.imageSize)));
    for (const s of pe.sections) {
      const size = Math.min(s.rawSize, align(Math.max(s.virtualSize, 1)), this.imageSize - s.rva);
      if (size > 0 && s.raw < bytes.length) this.write(this.base + s.rva, bytes.subarray(s.raw, Math.min(s.raw + size, bytes.length)));
    }
    this.directories = optional + (this.is64 ? 112 : 96);
    this.headerView = view;
    this.image = { path: this.program, base: this.base, size: this.imageSize, view, directories: this.directories, pe, entry: this.entry };
  }
  directory(n) { return this.headerView.getUint32(this.directories + n * 8, true); }
  directoryOf(image, n) { return image.view.getUint32(image.directories + n * 8, true); }
  imageAt(address) {
    if (address >= this.base && address < this.base + this.imageSize) return this.image;
    for (const image of this.libraries.values()) if (address >= image.base && address < image.base + image.size) return image;
    return null;
  }
  exceptionTable(image = this.image) {
    const start = this.directoryOf(image, 3), at = image.base + start, size = image.view.getUint32(image.directories + 28, true);
    if (!start || size < 12) return new Uint32Array();
    const mark = image === this.image ? this.tryRead(at, 64).join() : "library";
    if (image.functions?.mark !== mark) { const data = this.tryRead(at, size - (size % 12)); image.functions = { mark, table: new Uint32Array(data.buffer, 0, Math.floor(data.length / 12) * 3) }; }
    return image.functions.table;
  }

  buildModules() {
    this.modules = new Map();
    this.loadOrder = [];
    this.map(this.at.extra, 0x100000, "module");
    this.uc.HEAPU8.fill(0xc3, this.locate(this.at.extra, 1), this.locate(this.at.extra, 1) + 0x100000);
    this.extraNext = this.at.extra + 0x100;
    this.callbackReturn = this.at.extra + 0x10;
    this.threadReturn = this.at.extra + 0x20;
    this.gate = this.at.extra + 0x30;
    for (const name of ALWAYS_LOADED) this.loadModule(name);
    this.threadReturn = this.modules.get("kernel32.dll") + RETURN_PLACE;
  }
  canonical(name) {
    let key = name.toLowerCase().split(/[\\/]/).pop();
    if (!/\.\w{2,3}$/.test(key)) key += ".dll";
    if (/^api-ms-win-crt/.test(key)) return "ucrtbase.dll";
    if (/^(?:api-ms-win|ext-ms)/.test(key)) return "kernelbase.dll";
    return key;
  }
  isSystem(name) { const key = this.canonical(name); return /^(?:api-ms-win|ext-ms)-/i.test(name) || moduleNames.has(key) || PLAIN_DLLS.has(key) || CRT.test(key); }
  library(name) {
    const wanted = name.toLowerCase().replace(/\//g, "\\"), direct = wanted.includes("\\") && this.libraries.get(this.pc.normalize(wanted).toLowerCase());
    if (direct) return direct;
    const last = wanted.split("\\").pop(), key = /\.[a-z0-9]{1,4}$/.test(last) ? last : `${last}.dll`;
    for (const image of this.libraries.values()) if (image.name === key) return image;
    return null;
  }
  moduleBase(name) { return this.library(name)?.base ?? this.modules.get(this.canonical(name)) ?? 0; }
  isListed(base) { const dll = [...this.modules].find(([, at]) => at === base)?.[0]; return !dll || CRT.test(dll) || /^(?:kernelbase|wsock32)\.dll$/.test(dll) || Object.hasOwn(SIGNATURES, dll); }
  ordinalOf(base, number) { const dll = [...this.modules].find(([, at]) => at === base)?.[0], name = dll && ordinalName(dll, number); return name && !name.includes("#") ? name : null; }
  loadModule(name) {
    const key = this.canonical(name);
    if (this.modules.has(key)) return this.modules.get(key);
    if (!this.isSystem(key) || this.modules.size >= MODULE_ROOM) return 0;
    const base = this.at.modules + this.modules.size * MODULE_SIZE;
    this.map(base, MODULE_SIZE, "module");
    this.modules.set(key, base);
    const native = key === "ntdll.dll";
    const list = new Set(moduleNames.get(CRT.test(key) ? "msvcrt.dll" : key === "wsock32.dll" ? "ws2_32.dll" : key === "kernelbase.dll" ? "kernel32.dll" : key) ?? []);
    for (const name of [...(key === "kernelbase.dll" ? alsoExported("kernel32.dll") : []), ...alsoExported(key)]) list.add(name);
    if (native) for (const item of [...list]) if (/^Nt[A-Z]/.test(item)) list.add("Zw" + item.slice(2)); else if (/^Zw/.test(item)) list.add("Nt" + item.slice(2));
    const exports = [...list].sort((a, b) => (a < b ? -1 : 1));
    const image = this.moduleImage(key, exports, base, native);
    this.write(base, image);
    if (key === "kernelbase.dll") this.forwardTo(base);
    this.loadOrder.push([`C:\\Windows\\System32\\${key}`, base, MODULE_SIZE]);
    if (this.peb) this.linkModules();
    return base;
  }
  forwardTo(base) {
    const from = this.modules.get("kernel32.dll"), places = new Map();
    for (const [at, name] of this.stubs) if (at >= base && at < base + MODULE_SIZE) places.set(name, at);
    for (const [at, name] of this.stubs) if (at >= from && at < from + MODULE_SIZE && places.has(name)) this.putPtr(at + 8, places.get(name));
  }
  moduleImage(module, exports, base, native) {
    const image = new Uint8Array(MODULE_SIZE), v = new DataView(image.buffer);
    image.fill(0xc3, STUB_START);
    v.setUint16(0, 0x5a4d, true);
    v.setUint32(60, 0x80, true);
    v.setUint32(0x80, 0x4550, true);
    v.setUint16(0x84, this.is64 ? 0x8664 : 0x14c, true);
    v.setUint16(0x86, 1, true);
    v.setUint32(0x88, 0x5f0e1c2a, true);
    v.setUint16(0x94, this.is64 ? 0xf0 : 0xe0, true);
    v.setUint16(0x96, 0x2022, true);
    v.setUint16(0x98, this.is64 ? 0x20b : 0x10b, true);
    v.setUint32(0x98 + 32, 0x1000, true);
    v.setUint32(0x98 + 36, 0x1000, true);
    v.setUint32(0x98 + 56, MODULE_SIZE, true);
    v.setUint32(0x98 + 60, 0x1000, true);
    v.setUint32(0x98 + (this.is64 ? 108 : 92), 16, true);
    v.setUint32(0x98 + (this.is64 ? 112 : 96), 0x1000, true);
    v.setUint32(0x98 + (this.is64 ? 116 : 100), STUB_START - 0x1000, true);
    const section = 0x98 + (this.is64 ? 0xf0 : 0xe0);
    [46, 116, 101, 120, 116].forEach((c, i) => { image[section + i] = c; });
    [MODULE_SIZE - 0x1000, 0x1000, MODULE_SIZE - 0x1000, 0x1000].forEach((n, i) => v.setUint32(section + 8 + i * 4, n, true));
    v.setUint32(section + 36, 0x60000020, true);
    const functions = 0x1100, names = functions + exports.length * 4, ordinals = names + exports.length * 4;
    let text = ordinals + exports.length * 2;
    const put = (s) => { const at = text; for (let i = 0; i < s.length; i++) image[text++] = s.charCodeAt(i); image[text++] = 0; return at; };
    v.setUint32(0x100c, put(module), true);
    v.setUint32(0x1010, 1, true);
    v.setUint32(0x1014, exports.length, true);
    v.setUint32(0x1018, exports.length, true);
    v.setUint32(0x101c, functions, true);
    v.setUint32(0x1020, names, true);
    v.setUint32(0x1024, ordinals, true);
    let next = STUB_START;
    const places = new Map();
    const plain = module === "kernel32.dll" ? PLAIN_CODE[this.is64] : {};
    let room = PLAIN_START;
    if (module === "kernel32.dll") this.plainAt = base + PLAIN_START;
    if (module === "kernel32.dll") {
      let at = PLAIN_START + 0x400;
      for (const [name, code] of Object.entries(MEMORY_CODE[this.is64])) {
        image.set(Uint8Array.from(code.match(/../g), (pair) => parseInt(pair, 16)), at);
        this.names.set(name, base + at);
        if (name === "memmove") this.names.set("memcpy", base + at);
        at += 0x100;
      }
    }
    const quick = module === "kernel32.dll" ? QUICK_CODE[this.is64] : {};
    const placeQuick = (name, slow) => {
      const code = quick[name].match(/../g).map((pair) => parseInt(pair, 16)), at = room;
      room += (code.length + 4 + 15) & ~15;
      image.fill(0xcc, at, room);
      image.set(code, at);
      if (slow) v.setInt32(at + code.length, slow - at - code.length - 4, true);
      return at;
    };
    if (quick._errno) this.names.set("_errno", base + placeQuick("_errno", 0));
    exports.forEach((name, i) => {
      if (Object.hasOwn(plain, name)) { image.fill(0xcc, room, room + 16); image.set(plain[name], room); places.set(name, room); room += 16; }
      const twin = Object.hasOwn(plain, name) ? places.get(name) : native && name.startsWith("Zw") ? places.get("Nt" + name.slice(2)) : undefined;
      const stub = twin ?? next;
      if (twin === undefined) {
        next += native ? 32 : 16;
        places.set(name, stub);
        this.stubs.set(base + stub, name);
        if (native && /^Nt[A-Z]/.test(name)) {
          const number = this.syscalls.push(name) - 1;
          image.set(this.is64 ? [0x4c, 0x8b, 0xd1, 0xb8, number & 255, number >> 8, 0, 0, 0xf6, 4, 0x25, 8, 3, 0xfe, 0x7f, 1, 0x75, 3, 0x0f, 5, 0xc3, 0xcd, 0x2e, 0xc3] : [0xb8, number & 255, number >> 8, 0, 0, 0xba, 0, 0, 0, 0, 0xff, 0xd2, 0xc2, (signatures.get(name) ?? 0) * 4, 0], stub);
          if (!this.is64) v.setUint32(stub + 6, this.gate, true);
        } else if (module !== "kernel32.dll") image.set(this.is64 ? ENTRANCE_64 : ENTRANCE, stub);
        else if (this.is64) { image.set([0x48, 0xff, 0x25, 1, 0, 0, 0], stub); v.setBigUint64(stub + 8, BigInt(base + stub), true); } else { image.set([...FRAME_START, 0x5d, 0xff, 0x25], stub); v.setUint32(stub + 8, base + stub + 12, true); v.setUint32(stub + 12, base + stub, true); }
      }
      const entry = Object.hasOwn(quick, name) ? placeQuick(name, quick[name].endsWith("e9") ? stub : 0) : stub;
      v.setUint32(functions + i * 4, entry, true);
      v.setUint32(names + i * 4, put(name), true);
      v.setUint16(ordinals + i * 2, i, true);
      if (!this.names.has(name)) this.names.set(name, base + entry);
    });
    if (native && !this.is64) for (const place of LAST_PLACES) image.set([0x90, 0x90, 0x90, 0x90, 0x90, ...FRAME_START, 0x83, 0xec, 8, 0x33, 0xc0, 0x40, 0xc9, 0xc3], place - 5);
    return image;
  }

  address(name, dll = "") {
    if (!this.is64 && !this.adapters?.has(name) && (READY.has(name) || asksLetter(name) || APIS[adapted(name)])) this.adapt(name);
    if (this.adapters?.has(name)) return this.adapters.get(name);
    if (!this.names.has(name)) {
      if (this.extraNext >= this.at.extra + 0xff000) return this.at.extra + 0x40;
      const stub = this.extraNext;
      if (/^(?:\?|std:)/.test(name)) learnMember(name);
      this.extraNext += 16;
      this.stubs.set(stub, name);
      this.names.set(name, stub);
      if (dll && !this.isSystem(dll)) (this.foreign ??= new Map()).set(name, dll);
    }
    return this.names.get(name);
  }
  adapt(name) {
    if (!this.adapters) { this.adapters = new Map(); this.adapterNext = this.map(this.heapNext, PAGE, "process"); this.heapNext += 0x10000; }
    const at = this.adapterNext;
    this.write(at, READY.has(name) ? Uint8Array.from(READY.get(name)) : asksLetter(name) ? letterCode(name, this.ptr(this.dataExport("_pctype"))) : adapterCode(name, at, this.address(adapted(name))));
    this.adapterNext += 64;
    this.adapters.set(name, at);
  }
  exists(name) { return Boolean(APIS[name]) || (!this.is64 && Boolean(APIS[adapted(name)])) || signatures.has(name) || (/^Zw[A-Z]/.test(name) && this.exists(`Nt${name.slice(2)}`)) || (name[0] === "?" && learnMember(name)); }
  ownExport(name) {
    const table = this.directory(0);
    if (!table) return 0;
    const at = this.base + table, count = Math.min(this.u32(at + 24), 65536);
    if (typeof name === "number") { const index = name - this.u32(at + 16); return index >= 0 && index < this.u32(at + 20) ? this.base + this.u32(this.base + this.u32(at + 28) + index * 4) : 0; }
    for (let i = 0; i < count; i++) {
      if (this.string(this.base + this.u32(this.base + this.u32(at + 32) + i * 4), false) !== name) continue;
      return this.base + this.u32(this.base + this.u32(at + 28) + this.u16(this.base + this.u32(at + 36) + i * 2) * 4);
    }
    return 0;
  }

  linkImports(image = this.image, fresh = this.startups) {
    const table = this.directoryOf(image, 1), { base } = image, near = image.path.replace(/\\[^\\]+$/, "");
    if (!table) return;
    for (let i = 0; i < 512; i++) {
      const entry = base + table + i * 20;
      const nameRva = this.u32(entry + 12);
      if (!nameRva) break;
      const dll = this.string(base + nameRva, false).toLowerCase(), file = findLibrary(this, dll, near), library = file && mapLibrary(this, file, fresh);
      if (!library) if (!this.isSystem(dll)) this.missingFiles.add(dll); else this.loadModule(dll);
      this.linkTable(dll, base + (this.u32(entry) || this.u32(entry + 16)), base + this.u32(entry + 16), base, library);
    }
  }
  linkTable(dll, lookup, slot, base, library) {
    for (let n = 0; n < 8192; n++, lookup += this.word, slot += this.word) {
      const value = this.is64 ? this.big(lookup) : BigInt(this.u32(lookup));
      if (!value) break;
      const ordinal = value >> (this.is64 ? 63n : 31n), number = Number(value & 0xffffn);
      const name = ordinal ? ordinalName(dll, number) : this.string(base + Number(value & 0x7fffffffn) + 2, false);
      if (dll === "msvcrt.dll") this.oldRuntime.add(name);
      const found = library && exportOf(this, library, ordinal ? number : name);
      this.putPtr(slot, found || (DATA_EXPORTS[name] || (STREAM_LIBRARY.test(dll) && isStreamData(name)) ? this.dataExport(name) : this.address(name, dll)));
    }
  }
  isRuntimeName(name, module) { return RUNTIME_NAMES.has(name) && CRT.test([...this.modules].find(([, base]) => base === module)?.[0] ?? ""); }
  dataOf(name, module) {
    const dll = [...this.modules].find(([, base]) => base === module)?.[0] ?? "";
    return (DATA_EXPORTS[name] && CRT.test(dll)) || (STREAM_LIBRARY.test(dll) && isStreamData(name)) ? this.dataExport(name) : 0;
  }
  dataExport(name) {
    const key = "data:" + name;
    if (this.names.has(key)) return this.names.get(key);
    const at = this.alloc(1024);
    const place = isStreamData(name) ? fillStreamData(this, name, at) : fillData(this, name, at);
    this.names.set(key, place);
    return place;
  }
  variableList() {
    const own = this.state.variables, all = new Map(Object.entries(this.pc.variables ?? {}).map(([name, value]) => [name.toLowerCase(), [name, value]]));
    for (const [key, value] of own ?? []) if (value === null) all.delete(key); else all.set(key, [own.names?.get(key) ?? all.get(key)?.[0] ?? key, value]);
    return [...all.values()].map(([name, value]) => `${name}=${value}`);
  }
  commandLine() { return this.launchedAs || `"${this.program}"${this.extraArguments ? ` ${this.extraArguments}` : ""}`; }

  buildProcess() {
    const { at, word } = this;
    this.map(at.teb, 0x40000 + THREAD_ROOM * 0x2000, "process");
    this.map(SHARED_DATA, PAGE, "process");
    this.peb = at.teb;
    this.ldr = at.teb + 0x1000;
    this.nodes = at.teb + 0x4000;
    const wide = this.is64, p = (n) => this.peb + n * word;
    this.putPtr(p(2), this.base);
    this.putPtr(p(3), this.ldr);
    const parameters = at.teb + 0x2000;
    this.putPtr(p(4), parameters);
    this.put32(parameters, 0x800); this.put32(parameters + 4, 0x800); this.put32(parameters + 8, 1);
    this.putPtr(parameters + (wide ? 0x20 : 0x18), 0x10); this.putPtr(parameters + (wide ? 0x28 : 0x1c), 0x14); this.putPtr(parameters + (wide ? 0x30 : 0x20), 0x18);
    this.unicode(parameters + (wide ? 0x38 : 0x24), this.program.replace(/[^\\]+$/, ""));
    this.unicode(parameters + (wide ? 0x60 : 0x38), this.program);
    this.unicode(parameters + (wide ? 0x70 : 0x40), this.commandLine());
    const block = this.variableList().map((line) => `${line}\0`).join("") + "\0", environment = this.encode(block, true, false), place = this.alloc(environment.length + 2);
    this.write(place, environment);
    this.putPtr(parameters + (wide ? 0x80 : 0x48), place);
    const heap = this.alloc(0x400);
    this.put32(heap + (wide ? 0x70 : 0x40), 2);
    this.processHeap = heap;
    this.putPtr(this.peb + (wide ? 0x30 : 0x18), heap);
    this.put32(this.peb + (wide ? 0xb8 : 0x64), 8);
    for (const place of wide ? [0x38, 0x110] : [0x1c, 0xa0]) { const lock = this.alloc(40); this.putPtr(lock, -1); this.put32(lock + word, -1); this.putPtr(this.peb + place, lock); }
    const [major, minor, build, pack] = this.world.windows ?? [10, 0, 26200, 0];
    this.put32(this.peb + (wide ? 0x118 : 0xa4), major);
    this.put32(this.peb + (wide ? 0x11c : 0xa8), minor);
    this.put32(this.peb + (wide ? 0x120 : 0xac), build | (pack << 24));
    this.put32(this.peb + (wide ? 0x124 : 0xb0), 2);
    this.put32(this.peb + (wide ? 0x2c0 : 0x1d4), 1);
    this.put32(this.peb + (wide ? 0x10c : 0x9c), 0);
    this.write(SHARED_DATA + 0x30, this.encode("C:\\Windows", true));
    this.put32(SHARED_DATA + 4, 0xfa00000); this.put32(SHARED_DATA + 0x260, build); this.put32(SHARED_DATA + 0x264, 1); this.put32(SHARED_DATA + 0x268, 1);
    this.put32(SHARED_DATA + 0x26c, major); this.put32(SHARED_DATA + 0x270, minor); this.put32(SHARED_DATA + 0x3c0, 8);
    this.write(SHARED_DATA + 0x274, Uint8Array.from({ length: 64 }, (_, i) => ([3, 6, 7, 8, 9, 10, 12, 13, 14, 23].includes(i) ? 1 : 0)));
    this.floatThunk = at.teb + 0x3f00;
    if (!wide) this.write(this.floatThunk, Uint8Array.of(0xdd, 5, (this.floatThunk + 16) & 255, ((this.floatThunk + 16) >> 8) & 255, ((this.floatThunk + 16) >> 16) & 255, (this.floatThunk + 16) >>> 24, 0xc3));
    this.updateSharedClock();
    this.linkModules();
  }
  updateSharedClock() {
    const ticks = Math.floor(this.now()), time = 134100000000000000n + BigInt(Math.floor(this.now() + this.world.clockShift)) * 10000n;
    this.put64(SHARED_DATA + 0x320, BigInt(Math.floor(ticks / 15.625)));
    this.put64(SHARED_DATA + 8, BigInt(ticks) * 10000n); this.put32(SHARED_DATA + 16, Math.floor(ticks * 10000 / 4294967296));
    this.put64(SHARED_DATA + 0x14, time); this.put32(SHARED_DATA + 0x1c, Number(time >> 32n));
  }
  unicode(address, value) {
    const data = this.newString(value, true), size = value.length * 2;
    this.put32(address, size | ((size + 2) << 16));
    this.putPtr(address + this.word, data);
  }
  linkModules() {
    const { word, nodes, ldr } = this, all = [[this.program, this.base, this.imageSize], ...this.loadOrder];
    this.put32(ldr, wideSize(this.is64)); this.put32(ldr + 4, 1);
    all.forEach(([path, base, size], i) => {
      const node = nodes + i * 0x180, o = word * 6;
      if (this.ptr(node + o)) return;
      this.putPtr(node + o, base);
      this.putPtr(node + o + word, i ? 0 : this.base + this.entry);
      this.putPtr(node + o + word * 2, size);
      this.unicode(node + o + word * 3, path);
      this.unicode(node + o + word * 5, path.split("\\").pop());
      this.put32(node + o + word * 7, 0x80004);
      this.put16(node + o + word * 7 + 4, 0xffff);
      for (let n = 0, hash = node + 0x140; n < 1; n++) { this.putPtr(node + word * (this.is64 ? 14 : 15), hash); this.putPtr(hash, hash); this.putPtr(hash + word, hash); }
    });
    const order = all.map((_, i) => i), initial = order.filter((i) => i > 0);
    if (initial.length > 2) [initial[1], initial[2]] = [initial[2], initial[1]];
    [order, order, initial].forEach((list, kind) => {
      const head = ldr + (this.is64 ? 0x10 : 0x0c) + kind * word * 2, link = [head, ...list.map((i) => nodes + i * 0x180 + kind * word * 2)];
      link.forEach((place, i) => { this.putPtr(place, link[(i + 1) % link.length]); this.putPtr(place + word, link[(i + link.length - 1) % link.length]); });
    });
  }

  spawn(start, argument, title, suspended = false) {
    const id = this.threads.length;
    if (id >= THREAD_ROOM) { this.pc.log("process", "Started many threads"); return null; }
    const top = this.at.stack + id * 0x200000;
    if (!this.tryMap(top, STACK_SIZE, "stack")) return null;
    const teb = this.at.teb + 0x40000 + 0x2000 * id;
    this.putPtr(teb, this.is64 ? 0 : 0xffffffff);
    this.putPtr(teb + this.word, top + STACK_SIZE);
    this.putPtr(teb + this.word * 2, top);
    this.putPtr(teb + this.word * 6, teb);
    this.putPtr(teb + this.word * 8, this.id);
    this.putPtr(teb + this.word * 9, 0x1000 + id * 4);
    this.putPtr(teb + this.word * 12, this.peb);
    if (!this.is64) this.putPtr(teb + 0xc0, this.gate);
    this.tlsImages.forEach((image, index) => fillTls(this, teb, image, index));
    let stack = top + STACK_SIZE - 0x1000;
    if (this.is64) stack -= 0x28;
    else { stack -= 8; this.putPtr(stack + 4, argument); }
    this.putPtr(stack, this.threadReturn);
    if (!this.is64) {
      const [inner, outer] = [stack + 0x64, stack + 0x7c], [first, last] = lastHandlers(this);
      [[teb, inner], [inner, outer], [inner + 4, first], [outer, 0xffffffff], [outer + 4, last]].forEach(([at, value]) => this.putPtr(at, value));
    }
    const thread = { id, teb, title, done: false, suspended: suspended ? 1 : 0, callbacks: [], catches: [], saved: 0, start: { ip: start, sp: stack, argument }, waiting: null, syscall: null, exitCode: 0 };
    this.threads.push(thread);
    return thread;
  }
  giveEntry(thread) {
    const { ip, sp, argument } = thread.start;
    if (this.is64) { [ip, argument, ip].forEach((value, i) => this.setReg(["RDX", "R8", "R9"][i], value)); return; }
    for (const name of ["ECX", "EDX", "ESI", "EDI"]) this.setReg(name, ip);
    this.setReg("EBX", argument); this.setReg("EAX", sp + 0x58); this.setReg("EBP", sp + 12);
  }
  enter(thread) {
    this.current = thread;
    if (thread.saved) { this.uc._uc_context_restore(this.handle, thread.saved); return; }
    for (const name of Object.keys(this.registers)) this.setReg(name, name.endsWith("FLAGS") ? 0x202 : 0);
    for (const [name, value] of [["FPCW", 0x27f], ["FPTAG", 0xffff], ["MXCSR", 0x1f80]]) this.writeRegister(this.uc[`X86_REG_${name}`], value);
    if (this.is64) this.writeRegister(this.uc.X86_REG_GS_BASE, thread.teb);
    else this.setSegments(thread);
    this.setReg(this.sp, thread.start.sp);
    this.setReg(this.ip, thread.start.ip);
    const give = () => { if (this.is64) [thread.start.argument, ...(thread.start.more ?? [])].forEach((value, i) => this.setReg(["RCX", "RDX", "R8", "R9"][i], value)); if (!thread.id && !this.isLibrary) this.giveEntry(thread); };
    give();
    const callbacks = tlsCallbacks(this, this.image);
    const next = () => {
      const target = callbacks.shift();
      if (target) this.call(target, [this.base, thread.id ? 2 : 1, 0], next);
      else {
        this.setReg(this.ip, thread.start.ip);
        if (!thread.id) this.reachedEntry = true;
        give();
      }
    };
    if (!thread.id && this.startups.length) {
      const starts = startLibraries(this, this.startups.splice(0), 1);
      const step = (value) => { const { value: call, done } = starts.next(value); if (done) next(); else this.call(call.target, call.args, step); };
      step();
      return;
    }
    next();
  }
  leave(thread) {
    if (thread.done) { if (thread.saved) this.uc._uc_free(thread.saved); thread.saved = 0; return; }
    if (!thread.saved) {
      if (this.uc._uc_context_alloc(this.handle, this.scratch)) return;
      thread.saved = this.view.getUint32(this.scratch, true);
    }
    this.uc._uc_context_save(this.handle, thread.saved);
  }
  setSegments(thread) {
    const { uc } = this;
    const descriptor = (base, limit, access) => Uint8Array.from([limit & 255, (limit >> 8) & 255, base & 255, (base >> 8) & 255, (base >> 16) & 255, access, 0xc0 | ((limit >> 16) & 15), (base >>> 24) & 255]);
    if (!this.gdt) {
      this.gdt = this.map(0x1000, 0x1000, "process");
      const table = new Uint8Array(24), view = new DataView(table.buffer);
      view.setBigUint64(8, BigInt(this.gdt), true);
      view.setUint32(16, 0xfff, true);
      this.engine.reg_write(uc.X86_REG_GDTR, table);
      this.write(this.gdt + 8, descriptor(0, 0xfffff, 0x9b));
      for (const i of [2, 3, 4]) this.write(this.gdt + i * 8, descriptor(0, 0xfffff, 0x93));
    }
    const own = 8 + thread.id;
    this.write(this.gdt + own * 8, descriptor(thread.teb, 0xfffff, 0x93));
    [["CS", 1], ["DS", 2], ["ES", 3], ["SS", 4], ["FS", own]].forEach(([name, index]) => this.engine.reg_write(uc["X86_REG_" + name], new Uint8Array([(index * 8) & 255, (index * 8) >> 8, 0, 0])));
  }
  contextOf(thread, change) {
    const active = this.current;
    if (thread !== active) { this.leave(active); this.enter(thread); }
    const context = capture(this);
    change?.(context);
    if (thread !== active) { this.leave(thread); this.enter(active); }
    return context;
  }

  exactArgument(index) {
    if (!this.is64) return BigInt(this.argument(index));
    if (index < 4) return this.regBig(index === 0 && this.current.syscall ? "R10" : ["RCX", "RDX", "R8", "R9"][index]);
    return this.big(this.reg("RSP") + 8 * (index + 1));
  }
  argument(index) {
    const { syscall } = this.current;
    if (this.is64) {
      if (index < 4) return this.reg(index === 0 && syscall ? "R10" : ["RCX", "RDX", "R8", "R9"][index]);
      return this.ptr(this.reg("RSP") + 8 * (index + 1));
    }
    return this.ptr(this.reg("ESP") + 4 * (index + 1 + (syscall ? syscall.skip : 0)));
  }
  finish(value, count) {
    const { syscall } = this.current;
    this.setReg(this.ax, value);
    if (syscall) {
      this.current.syscall = null;
      this.setReg(this.ip, syscall.back);
      if (syscall.pop) this.setReg(this.sp, this.reg(this.sp) + syscall.pop);
      return;
    }
    const stack = this.reg(this.sp);
    this.setReg(this.sp, stack + this.word + (this.is64 ? 0 : count * 4));
    this.setReg(this.ip, this.ptr(stack));
  }
  call(target, values, then, { registers, origin, base } = {}) {
    this.activeCall?.keep();
    const stack = this.reg(this.sp);
    let next = stack - 0x80;
    next -= next % 16;
    if (this.is64) {
      ["RCX", "RDX", "R8", "R9"].forEach((name, i) => values[i] !== undefined && this.setReg(name, values[i]));
      next -= 0x28 + (values.length > 4 ? align((values.length - 4) * 8, 16) : 0);
      values.slice(4).forEach((value, i) => this.putPtr(next + 0x28 + i * 8, value));
    } else {
      next -= 4 * values.length + 4;
      values.forEach((value, i) => this.putPtr(next + 4 + i * 4, value));
    }
    for (const [name, value] of Object.entries(registers ?? {})) this.setReg(name, value);
    this.current.callbacks.push({ stack, sp: next, base: base ?? stack, origin, then, syscall: this.current.syscall });
    this.current.syscall = null;
    this.putPtr(next, this.callbackReturn);
    this.setReg(this.sp, next);
    this.setReg(this.ip, target);
  }
  drive(iterator, task, done) {
    const stack = this.reg(this.sp);
    const step = (input) => {
      this.task = task;
      const { value, done: over } = iterator.next(input);
      if (this.ended) return;
      if (over) {
        if (value !== undefined) { this.setReg(this.sp, stack); done(value); }
        return;
      }
      if (value.ready) {
        this.current.waiting = { ready: value.ready, until: value.milliseconds >= 0xffffffff ? Infinity : this.now() + value.milliseconds, wake: step };
        this.yield();
        return;
      }
      this.call(value.target, value.args ?? [], step, { registers: value.registers, origin: value.origin ?? task.origin, base: task.base });
    };
    step();
  }

  trap(address) {
    const thread = this.current;
    if (address === this.threadReturn) { thread.exitCode = this.reg(this.ax); thread.done = true; return; }
    if (address === this.callbackReturn) {
      const frame = thread.callbacks.pop();
      if (!frame) { this.stop("crash"); return; }
      const value = this.reg(this.ax);
      this.setReg(this.sp, frame.stack);
      thread.syscall = frame.syscall;
      this.activeCall = null;
      frame.then(value);
      return;
    }
    if (address === this.gate) { this.systemCall(this.reg("EAX"), this.ptr(this.reg("ESP")), { skip: 1, pop: 4 }); return; }
    let name = this.stubs.get(address) ?? this.enterInside(address);
    if (!name) {
      const start = this.stubs.get(address - (address % 32));
      if (start && this.is64 && address % 32 === 0x12 && /^Nt/.test(start)) { this.systemCall(this.reg("RAX"), address + 2, { skip: 0 }); return; }
      if (start && this.is64 && address % 32 === 0x14) { this.setReg(this.ip, this.ptr(this.reg(this.sp))); this.setReg(this.sp, this.reg(this.sp) + 8); return; }
      this.stop("crash");
      this.lastCrash = { at: address.toString(16), jumped: true, last: this.recent };
      return;
    }
    this.invoke(name);
  }
  enterInside(address) {
    for (const start of [address - (address % 16), address - (address % 32)]) {
      const name = this.stubs.get(start), inside = address - start;
      if (!name) continue;
      const short = this.modules.get("kernel32.dll"), framed = !/^(?:Nt|Zw)[A-Z]/.test(name) && !(this.is64 && start >= short && start < short + MODULE_SIZE), pushed = (this.is64 ? PUSHED_64 : PUSHED).get(inside);
      if (!framed || pushed === undefined) { if (inside > 8) continue; return name; }
      const stack = this.reg(this.sp) + pushed;
      if (this.is64) { if (pushed) this.setReg("RDI", this.ptr(stack - 8)); this.setReg("RSP", stack); }
      else { this.setReg("EBP", this.ptr(stack)); this.setReg("ESP", stack + 4); }
      return name;
    }
    return undefined;
  }
  invoke(name) {
    this.apiCalls++;
    this.recent = [name, ...(this.recent ?? [])].slice(0, 6);
    const api = APIS[name] ?? APIS[name.replace(/^_o_/, "")] ?? (/^Zw/.test(name) ? APIS["Nt" + name.slice(2)] : undefined);
    if (!api) { this.answerUnknown(name); return; }
    const [count, handler, convention] = api, cleanup = convention === "c" ? 0 : count;
    const context = new Call(this, name.replace(/^_o_/, ""), this.current, cleanup);
    this.activeCall = context;
    this.task = { base: this.reg(this.sp), api: true, cleanup };
    const result = handler(context);
    this.activeCall = null;
    if (result === undefined || this.ended) return;
    if (typeof result === "object" && result !== null && typeof result.next === "function") {
      context.keep();
      this.drive(result, { base: this.task.base, api: true, cleanup, origin: null }, (value) => this.finish(value, cleanup));
      return;
    }
    this.finish(result === true ? 1 : result === false || result === null ? 0 : result, cleanup);
  }
  answerUnknown(name) {
    this.unknown.add(name);
    this.guessed.add(name);
    const dll = this.foreign?.get(name);
    if (dll) this.calledForeign = dll;
    let count = 0;
    if (!this.is64) count = signatures.get(name) ?? otherCounts.get(name) ?? argumentsOf(name, false) ?? (/^\?|^_|^[a-z]/.test(name) && !dll ? 0 : guessArguments(this, this.ptr(this.reg(this.sp))));
    this.finish(refusals.get(name) ?? (UNSUPPORTED.test(name) ? 0x80004001 : /^Nt|^Zw/.test(name) ? 0xc0000002 : LISTING.test(name) ? 259 : 0), count);
  }
  systemCall(number, back, { skip = 0, pop = 0 } = {}) {
    const name = this.syscalls[number & 0xffff];
    this.pc.log("evasion", "Used direct system calls to avoid security tools", "", 2);
    this.current.syscall = { back, skip, pop };
    if (!name) { this.finish(0xc000001c, 0); return; }
    this.invoke(name);
  }

  fault(details) {
    if (this.interrupt === 0) this.setReg(this.ip, findDivision(this, this.reg(this.ip)));
    const found = details.record ?? describeFault(this, details);
    if (!found) { this.setReg(this.ip, this.reg(this.ip) + 1); return; }
    const at = this.reg(this.ip);
    this.lastCrash = { at: at.toString(16), code: found.code.toString(16), access: this.badAccess, last: this.recent, inside: details.inside };
    if (found.final || this.isStuck(found)) { this.stop("crash"); return; }
    const context = capture(this);
    context.set(context.ip, found.ip);
    const stack = this.reg(this.sp);
    if (!this.region(stack - 0x2000) || !this.region(stack)) { this.stop("crash"); return; }
    this.setReg(this.sp, stack - 0x100);
    this.current.syscall = null;
    this.drive(raise(this, { code: found.code, address: found.address, parameters: found.parameters }, context), { base: stack, api: false, origin: context }, () => {});
  }

  isStuck(found) {
    const state = [found.code, this.current.id, ...GENERAL[this.is64].map((name) => this.regBig(name))].join();
    this.sameFaults = state === this.lastFault ? this.sameFaults + 1 : 0;
    this.lastFault = state;
    return this.sameFaults > SAME_FAULTS;
  }

  stop(reason) {
    if (this.current?.probing && !this.current.done && /^(?:crash|exception|finished)$/.test(reason)) { this.current.done = true; return; }
    this.ended ??= reason;
  }
  yield() { this.switching = true; }
  isStub(address) { return !(address >= this.plainAt && address < this.plainAt + PLAIN_ROOM) && (address >= this.at.modules && address < this.at.modules + MODULE_ROOM * MODULE_SIZE) || (address >= this.at.extra && address < this.at.extra + 0x100000); }

  guard(work, inside) {
    try { work(); } catch (error) {
      this.activeCall = null;
      if (/^bad guest/.test(error.message)) {
        try { this.fault({ record: { code: 0xc0000005, address: this.reg(this.ip), ip: this.reg(this.ip), parameters: [this.badAccess?.type === 20 ? 1 : 0, this.badAccess?.address ?? 0] }, inside }); } catch { this.stop("crash"); }
        return;
      }
      if (this.problems.length < 50) this.problems.push(`${inside ?? "run"}: ${error.stack ?? error}`);
      if (error instanceof WebAssembly.RuntimeError) { this.ended ??= "crash"; return; }
      try { this.finish(0, APIS[inside]?.[2] === "c" ? 0 : APIS[inside]?.[0] ?? 0); } catch { this.stop("crash"); }
    }
  }

  slice() {
    const { uc } = this, until = this.is64 ? 0xfffffffffffff000n : 0xfffff000n, thread = this.current;
    this.switching = false;
    const { waiting } = thread;
    if (waiting) {
      thread.waiting = null;
      this.guard(() => waiting.wake(!waiting.ready()), this.recent?.[0]);
    }
    let calls = 0, faults = 0;
    while (!this.ended && !this.switching && !thread.done) {
      const from = this.reg(this.ip);
      this.trapped = 0;
      if (this.isStub(from)) this.trapped = from;
      else {
        this.badAccess = null;
        this.interrupt = undefined;
        this.expired = this.directCall = this.privileged = false;
        let code;
        try { code = uc._uc_emu_start(this.handle, BigInt(from), until, 0n, 0); } catch (error) { this.problems.push(`engine: ${error.message}`); this.ended ??= "crash"; return; }
        if (!this.trapped) {
          if (this.ranReply) { thread.done = true; if (thread.id === 0) this.stop("finished"); return; }
          if (this.directCall) this.guard(() => this.systemCall(this.reg("RAX"), this.reg("RIP")));
          else if (this.interrupt !== undefined || code) this.guard(() => (this.interrupt === TICKS && !this.is64 ? this.setReg("EAX", Math.floor(this.now())) : this.interrupt === 0x2e ? this.systemCall(this.reg(this.ax), this.reg(this.ip)) : this.fault({ code, interrupt: this.interrupt, access: this.badAccess })));
          else if (this.privileged) this.guard(() => { const at = this.reg(this.ip); this.fault({ record: { code: 0xc0000096, address: at, ip: at, parameters: [] } }); });
          else if (this.expired) { if (this.afterBlocks()) return; } else this.guard(() => this.fault({ code: 0 }));
          if (!this.expired && (++faults & 15) === 0 && performance.now() > this.sliceEnd) return;
          continue;
        }
      }
      this.guard(() => this.trap(this.trapped), this.stubs.get(this.trapped));
      if ((++calls & 1023) === 0 && this.options.skipLoops !== false) this.skipCounting();
      if ((calls & 63) === 0) {
        if (uc.translator?.waiting > 32) uc.translator.work();
        if (performance.now() > this.sliceEnd) return;
      }
      if (this.apiCalls > this.maxCalls) this.stop("time");
    }
  }
  skipCounting() {
    const finished = finishString(this);
    if (finished) { this.blocks += finished; return; }
    if (this.loopRest > 0) { this.loopRest--; return; }
    const others = this.threads.filter((t) => t !== this.current && !t.done && !t.suspended), now = this.now();
    if (others.some((t) => !t.waiting || t.waiting.until <= now) || this.isStub(this.reg(this.ip))) return;
    const skipped = skipRounds(this, others.reduce((least, t) => Math.min(least, (t.waiting.until - now) * 20000), Infinity));
    if (!skipped) { this.loopPause = Math.min(64, (this.loopPause ?? 1) * 2); this.loopRest = this.loopPause; return; }
    this.loopPause = 1;
    this.blocks += skipped.rounds * skipped.blocks;
    this.codeBytes = (this.codeBytes ?? 0) + skipped.rounds * skipped.steps * 4;
    this.skippedRounds = (this.skippedRounds ?? 0) + skipped.rounds;
  }
  afterBlocks() {
    if (this.options.skipLoops !== false) this.skipCounting();
    this.uc.translator?.work();
    this.updateSharedClock();
    this.countCode();
    return performance.now() > this.sliceEnd || this.threads.length > 1;
  }

  next(others = false) {
    const alive = this.threads.filter((t) => !t.done);
    if (!alive.length) { this.stop("finished"); return null; }
    const active = alive.filter((t) => !t.suspended);
    const order = [...active.filter((t) => t.id > this.current.id), ...active.filter((t) => t.id <= this.current.id)];
    const now = this.now();
    const ready = order.find((t) => !t.waiting || t.waiting.until <= now || t.waiting.ready());
    if (ready) return ready;
    if (others) return null;
    const soonest = order.reduce((best, t) => (!best || t.waiting.until < best.waiting.until ? t : best), null);
    this.jumps = (this.jumps ?? 0) + 1;
    if ((!soonest || soonest.waiting.until === Infinity) && this.state.person?.()) return this.next(others);
    if (!soonest || soonest.waiting.until === Infinity || this.jumps > this.patience || this.idles() || this.state.skipped > 3 * 86400000) { this.stop("waiting"); return null; }
    this.passTime(Math.max(0, soonest.waiting.until - now) + 0.001);
    this.updateSharedClock();
    return soonest;
  }
  idles() {
    const events = this.pc.events.length, quiet = this.quiet?.events === events ? this.quiet : (this.quiet = { events, jumps: this.jumps, since: this.now(), clock: performance.now() });
    const rounds = this.jumps - quiet.jumps, passed = this.now() - quiet.since;
    return rounds > QUIET_JUMPS && (passed > QUIET_TIME || (passed > QUIET_TIME / 10 && performance.now() - quiet.clock > 2500));
  }
  soonest() {
    if (this.held) return Infinity;
    return this.threads.reduce((best, t) => (t.done || t.suspended ? best : Math.min(best, t.waiting ? Math.max(0, t.waiting.until - this.now()) : 0)), Infinity);
  }
  begin() {
    this.main = this.spawn(this.isLibrary ? this.address("StartGivenLibrary") : this.base + this.entry, this.peb, "main");
    if (this.isLibrary) this.putPtr(this.main.start.sp, this.address("StartNextExport"));
    this.fresh = true;
  }
  turn(others) {
    try {
      if (this.held) return false;
      if (this.fresh) { this.fresh = false; this.enter(this.main); } else {
        const following = this.next(others);
        if (this.ended || !following) return Boolean(this.ended);
        if (following !== this.current) { this.leave(this.current); this.enter(following); }
      }
      this.slice();
    } catch (error) {
      this.problems.push(`run: ${error.stack ?? error}`);
      this.stop("crash");
    }
    return true;
  }
  adoptImage(base) {
    const region = this.region(base);
    if (!region) return;
    const head = this.tryRead(base, 4096), headView = new DataView(head.buffer), header = headView.getUint32(60, true);
    if (head[0] !== 0x4d || header > 3000 || headView.getUint32(header, true) !== 0x4550) return;
    const size = Math.min(align(headView.getUint32(header + 80, true)), region.end - base), bytes = this.tryRead(base, size), view = new DataView(bytes.buffer);
    const optional = header + 24, count = view.getUint16(header + 6, true), sections = optional + view.getUint16(header + 20, true);
    for (let i = 0; i < count && sections + i * 40 + 40 < bytes.length; i++) { const at = sections + i * 40; view.setUint32(at + 16, view.getUint32(at + 8, true), true); view.setUint32(at + 20, view.getUint32(at + 12, true), true); }
    const pe = parsePe(bytes);
    if (!pe || pe.is64 !== this.is64) return;
    this.pe = pe; this.base = base; this.imageSize = size; this.headerView = view; this.imageChanged = true;
    this.directories = optional + (this.is64 ? 112 : 96);
    this.entry = view.getUint32(optional + 16, true);
    this.image = { path: this.program, base, size, view, directories: this.directories, pe, entry: this.entry };
    this.linkImports();
    if (this.directory(9)) { this.tlsImages[0] = this.image; const place = this.ptr(base + this.directory(9) + this.word * 2); if (place) this.put32(place, 0); fillTls(this, this.threads[0].teb, this.image, 0); }
    this.unpackedRegions.push({ kind: "memory", address: base, bytes });
  }

  async run(tick = async () => {}) {
    const family = new Family(this, this.options.openEngine ?? (engineFactory && (() => openUnicorn(engineFactory))), (uc, bytes, options) => new Machine(uc, bytes, this.pc, { ...this.options, arguments: "", world: this.world, variables: undefined, ...options }));
    this.family = family;
    try { await family.run(tick); } catch (error) {
      this.problems.push(`run: ${error.stack ?? error}`);
      this.stop("crash");
    }
    if ((this.ended === "crash" || this.ended === "exception") && this.calledForeign) this.ended = `needed ${this.calledForeign}, a separate file that is not here`;
    this.countCode();
    const { machines } = family, unknown = [...new Set(machines.flatMap((m) => [...m.unknown]))];
    this.children = machines.slice(1).map((m) => ({ program: m.program, command: m.launchedAs, ended: m.ended, apiCalls: m.apiCalls, unknown: [...m.unknown], problems: m.problems, lastCrash: m.lastCrash, instructions: Math.round((m.codeBytes ?? 0) / 4) }));
    for (const child of machines.slice(1)) for (const region of child.unpackedRegions) this.unpackedRegions.push(region);
    const done = (this.ended ?? "finished") === "finished";
    const ended = done && machines.some((m) => m.ended === "time" && !m.booted) ? "time" : done && machines.some((m) => m.guessed.size || (!m.booted && /^(?:crash|exception)$/.test(m.ended))) ? "incomplete" : this.ended ?? "finished";
    if (done) this.ended = ended;
    return { ended, apiCalls: machines.reduce((n, m) => n + m.apiCalls, 0), unknown, threads: this.threads.length, progress: this.progress(), children: this.children };
  }
  countCode() {
    if (!this.counter) return;
    this.codeBytes = (this.codeBytes ?? 0) + (this.counter.b.value >>> 0);
    this.counter.b.value = 0;
  }
  progress() {
    const { ended = "finished", lastCrash } = this, missing = [...this.unknown], blamed = lastCrash?.last?.find((name) => this.unknown.has(name));
    const visible = this.pc.events.some((e) => e.kind !== "info" && !/^Checked if|^Looked for analysis/.test(e.title));
    let stoppedAt = "";
    if (ended === "crash" || ended === "exception") stoppedAt = blamed ? `It crashed after it asked Windows for "${blamed}", which the fake PC does not have.` : "It crashed inside the fake PC.";
    else if (ended === "incomplete") {
      const [first] = (this.family?.machines ?? [this]).flatMap((m) => [...m.guessed]);
      stoppedAt = first ? `It asked Windows for "${first}", which the fake PC does not have, so it may have skipped steps.` : "A program that it started crashed inside the fake PC.";
    }
    else if (ended === "time") stoppedAt = "It was still working when the time ran out.";
    else if (ended === "waiting") stoppedAt = "It was waiting for something that does not happen in the fake PC.";
    else if (ended.startsWith("needed")) stoppedAt = `It needs another file that is not here: ${this.calledForeign}.`;
    const all = this.family?.machines ?? [this], sum = (value) => all.reduce((n, m) => n + value(m), 0);
    return { instructions: Math.round(sum((m) => m.codeBytes ?? 0) / 4), apiCalls: sum((m) => m.apiCalls), programs: all.length, reachedEntry: Boolean(this.reachedEntry), stoppedAt, missing, early: Boolean(stoppedAt) && !visible, settled: ended === "waiting" && all.every((m) => !m.guessed.size && !/^(?:crash|exception|needed)/.test(m.ended ?? "")) };
  }

  noteText(value) {
    if (value.length < 6 || this.textSize > 4000000 || this.texts.has(value)) return;
    this.keepText(value);
  }
  isOnlyTold(value) {
    const told = this.pc.toldNames, low = value.toLowerCase();
    if (!told || this.ownTexts.has(value)) return false;
    return told.has(low) || (/^[a-z]:\\[^:*?"<>|]+$/.test(low) && told.has(low.split("\\").pop()));
  }
  keepText(value) {
    if (this.readsItself && this.ownTexts.size < 200000) this.ownTexts.add(value);
    if (this.texts.has(value) || this.textSize > 4000000 || isDecoyText(value)) return;
    this.texts.add(value);
    this.textSize += value.length;
  }
  collectBytes(bytes) {
    this.textBudget -= bytes.length;
    if (this.textBudget < 0) return;
    findText(bytes, (value) => this.keepText(value));
  }
  collectRegion(region) {
    if (!region.raw || region.kind === "module" || region.kind === "process" || region.kind === "library") return;
    const size = region.end - region.start, heap = this.uc.HEAPU8;
    for (let done = 0; done < size && this.textBudget > 0 && this.textSize < 4000000; done += 65536) {
      const at = region.host + done, end = Math.min(at + 65536, region.host + size);
      if (region.kind === "image" && !this.imagePartChanged(done, end - at)) continue;
      const part = heap.subarray(at, end);
      if (!part.some((b) => b)) continue;
      this.collectBytes(part);
    }
  }
  imagePartChanged(rva, size) {
    const heap = this.uc.HEAPU8, host = this.locate(this.base, 1);
    for (const s of this.pe.sections) {
      const from = Math.max(rva, s.rva), to = Math.min(rva + size, s.rva + Math.max(s.virtualSize, s.rawSize));
      for (let at = from; at < to; at++) {
        const inside = at - s.rva < s.rawSize ? this.bytes[s.raw + at - s.rva] ?? 0 : 0;
        if (heap[host + at] !== inside) return true;
      }
    }
    return false;
  }
  memoryText({ limit = 2000000 } = {}) {
    this.textBudget = Math.max(this.textBudget, 48 * 1024 * 1024);
    this.readsItself = true;
    for (const { bytes } of this.unpackedRegions) this.collectBytes(bytes);
    for (const region of this.regions) if (region.kind === "image") this.collectRegion(region);
    this.readsItself = false;
    for (const region of this.regions.filter(({ kind }) => kind !== "image").sort((a, b) => TEXT_ORDER.indexOf(b.kind) - TEXT_ORDER.indexOf(a.kind))) this.collectRegion(region);
    const out = [];
    let size = 0;
    const all = new Set(this.texts);
    for (const child of this.family?.root === this ? this.family.machines.slice(1) : []) for (const value of (child.finalText ?? "").split("\n")) all.add(value);
    for (const value of all) {
      if (this.isOnlyTold(value)) continue;
      if (size + value.length > limit) break;
      out.push(value);
      size += value.length + 1;
    }
    return out.join("\n");
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      for (const region of this.regions) if (region.raw) this.uc._free(region.raw);
      this.regions = [];
      this.uc._uc_close(this.handle);
    } catch {}
  }
}

const TEXT_ORDER = ["image", "stack", "heap", "pages"];
const wideSize = (is64) => (is64 ? 0x58 : 0x30);
const latinText = new TextDecoder("latin1"), plainText = new TextDecoder(), wideText = new TextDecoder("utf-16le");
const decodeText = (bytes, wide) => (wide ? wideText : plainText).decode(bytes);

export function findText(bytes, give, least = 6) {
  const readable = (b) => (b >= 32 && b < 127) || b === 9 || b === 10 || b === 13;
  let start = -1;
  for (let i = 0; i <= bytes.length; i++) {
    if (i < bytes.length && readable(bytes[i])) { if (start < 0) start = i; continue; }
    if (start < 0) continue;
    if (i - start >= least) give(latinText.decode(bytes.slice(start, Math.min(i, start + 200000))));
    else if (i - start === 1 && bytes[i] === 0) {
      let end = i + 1;
      while (end + 1 < bytes.length && readable(bytes[end]) && bytes[end + 1] === 0) end += 2;
      if (end - start >= least * 2) { give(wideText.decode(bytes.slice(start, Math.min(end, start + 400000)))); i = end - 1; }
    }
    start = -1;
  }
}

const LISTING = /^(?:Reg|Power|SH|Msi|WNet|Evt|Clus|Res|Mprs?)\w*Enum(?!erator)/;
const UNSUPPORTED = /^(?:Ro[A-Z]|Windows[A-Z]|Dwm|SHCreate|SHGet(?!File)|CoGet|CoCreate|CoMarshal|CoRegister|CLSIDFrom|OleCreate|OleLoad|D3D|DXGI|Direct|Create(?:DXGI|UxTheme|Uri)|Taskbar|Dll(?:Get|Reg)|PS|Prop|Variant(?!Clear|Init)|AddDependencyToProcessPackageGraph|Mddboot|SetThreadDescription|GetThreadDescription)/;
const DATA_EXPORTS = { _acmdln: 1, _wcmdln: 1, _fmode: 1, _commode: 1, __initenv: 1, __winitenv: 1, _environ: 1, _wenviron: 1, __argc: 1, __argv: 1, __wargv: 1, _iob: 1, _adjust_fdiv: 1, _daylight: 1, _timezone: 1, _HUGE: 1, __mb_cur_max: 1, _pctype: 1, _pwctype: 1, _mbctype: 1, __pioinfo: 1, _osver: 1, _winver: 1, _winmajor: 1, _winminor: 1, _pgmptr: 1, _wpgmptr: 1, __badioinfo: 1, _sys_nerr: 1, _tzname: 1 };

export function canRun(bytes) {
  const pe = parsePe(bytes);
  if (!pe) return { ok: false, reason: "The fake PC runs Windows programs (.exe)." };
  if (pe.isDotNet) return { ok: false, reason: "This is a .NET program. The fake PC cannot run .NET yet." };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), machine = view.getUint16(view.getUint32(60, true) + 4, true);
  if (machine !== 0x8664 && machine !== 0x14c) return { ok: false, reason: "This program is made for another kind of processor (ARM)." };
  if (pe.isDll && !pe.exports.length && !view.getUint32(view.getUint32(60, true) + 40, true)) return { ok: false, reason: "This library (.dll) holds no program code that could start." };
  return { ok: true };
}
