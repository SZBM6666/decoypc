import { APIS } from "./api.js";

const NO_FILE = 2, NO_HANDLE = 6, BAD_VALUE = 87, BAD_NAME = 123, NO_WINDOW = 1400, NO_MENU = 1401, NO_PRIVILEGE = 1313, NO_RESOURCE = 1813, NO_PROVIDER = 0x80090014;
const both = (names) => names.split(" ").flatMap((name) => (name.endsWith("*") ? [`${name.slice(0, -1)}A`, `${name.slice(0, -1)}W`] : [name]));
const refuse = (names, code, isWrong) => {
  for (const name of both(names)) {
    const handler = APIS[name]?.[1];
    if (handler) APIS[name][1] = (c) => (isWrong(c) ? c.fail(code) : handler(c));
  }
};

const isEmpty = (c) => !c.n(0);
refuse("FlushFileBuffers SetFileTime LockFile UnlockFile LockFileEx UnlockFileEx CancelIo SetFileInformationByHandle AssignProcessToJobObject SetInformationJobObject TerminateJobObject SetNamedPipeHandleState DisconnectNamedPipe SetConsoleMode SetConsoleTextAttribute SetConsoleCursorPosition SetConsoleCursorInfo SetConsoleScreenBufferSize SetThreadPriority SetThreadPriorityBoost SetPriorityClass SetProcessPriorityBoost SetProcessAffinityMask SetProcessWorkingSetSize SetHandleInformation FlushConsoleInputBuffer", NO_HANDLE, isEmpty);
refuse("CloseHandle GetProcessId GetThreadId TerminateProcess TerminateThread GetFileType ReadFile WriteFile GetExitCodeProcess GetExitCodeThread DuplicateHandle GlobalUnlock GetConsoleMode GetConsoleScreenBufferInfo GetNamedPipeInfo ConnectNamedPipe ReleaseMutex GetPriorityClass GetProcessTimes GetMailslotInfo GetOverlappedResult", NO_HANDLE, isEmpty);
refuse("AdjustTokenPrivileges SetTokenInformation ImpersonateLoggedOnUser IsValidSid IsValidAcl IsValidSecurityDescriptor CryptReleaseContext CryptDestroyKey CryptDestroyHash CryptSetHashParam CryptCreateHash CryptGenRandom CryptHashData OpenProcessToken GetTokenInformation DeregisterEventSource CloseEventLog ReportEvent* CloseServiceHandle GetModuleFileNameEx*", NO_HANDLE, isEmpty);
refuse("InternetCloseHandle InternetReadFile InternetConnect* HttpOpenRequest*", NO_HANDLE, isEmpty);
refuse("DeleteMetaFile DeleteEnhMetaFile FillRect DrawEdge DrawFrameControl DrawIconEx DeleteObject DeleteDC GetObject* GetDeviceCaps GetBitmapBits ImageList_Destroy", NO_HANDLE, isEmpty);
refuse("UpdateWindow IsWindowUnicode MoveWindow SetForegroundWindow BringWindowToTop SetMenu DrawMenuBar ScreenToClient ClientToScreen SetLayeredWindowAttributes UpdateLayeredWindow SetWindowRgn SetWindowPlacement FlashWindow OpenIcon CloseWindow GetClassName* GetWindowRect GetClientRect GetWindowLong* SetWindowLong* GetWindowLongPtr* SetWindowLongPtr* GetWindowThreadProcessId ShowWindow EndDialog SetWindowText* SetWindowPos IsWindowEnabled BeginPaint GetWindowPlacement UnhookWindowsHookEx GetMonitorInfo* GetUserObjectInformation*", NO_WINDOW, isEmpty);
refuse("AppendMenu* InsertMenu* ModifyMenu* InsertMenuItem* SetMenuItemInfo* RemoveMenu DeleteMenu DestroyMenu TrackPopupMenu DestroyIcon DestroyCursor GetIconInfo", NO_MENU, isEmpty);

const ofWindows = (id) => id >= 32512 && id <= 32767;
refuse("LoadIcon* LoadCursor* LoadBitmap*", NO_RESOURCE, (c) => !c.n(0) && !ofWindows(c.n(1)));
refuse("LoadMenu* LoadAccelerators*", NO_RESOURCE, isEmpty);
refuse("LoadImage*", NO_FILE, (c) => (c.d(5) & 0x10 ? c.n(1) > 0xffff && !c.pc.lookup(c.s(1)) : !c.n(0) && !ofWindows(c.n(1))));

const isNoWindow = (c) => c.n(0) && c.d(0) !== 0xffff && !APIS.IsWindow[1](c);
refuse("PostMessage* SetTimer GetDC GetWindowDC", NO_WINDOW, isNoWindow);
refuse("ReleaseDC", NO_HANDLE, (c) => !c.n(1));

const LANGUAGES = 0x92, GENERAL = new Set([0, 0x400, 0x800, 0xc00, 0x1000, 0x1400]);
const isNoLanguage = (c) => { const id = c.d(0), language = id & 0x3ff; return !GENERAL.has(id) && ((id & 0xfff0ffff) > 0xffff || !language || (language > LANGUAGES && language !== 0x7f)); };
refuse("GetLocaleInfo* GetNumberFormat* GetCurrencyFormat* GetStringTypeA GetStringTypeEx* LCMapString*", BAD_VALUE, isNoLanguage);
refuse("IsValidLocale", BAD_VALUE, (c) => !c.d(0) || isNoLanguage(c));
refuse("GetCPInfo", BAD_VALUE, (c) => c.d(0) > 3 && !APIS.IsValidCodePage[1](c));

refuse("GetVolumeInformation* GetDiskFreeSpace*", BAD_NAME, (c) => c.n(0) && !/^(?:[a-z]:|\\\\)/i.test(c.s(0)));
refuse("GetSysColor GetSysColorBrush", BAD_VALUE, (c) => c.d(0) > 30);
refuse("GetStockObject", BAD_VALUE, (c) => c.d(0) > 19);
refuse("SystemParametersInfo*", BAD_VALUE, (c) => c.d(0) > 0x3000);
refuse("SHGetSpecialFolderPath*", BAD_VALUE, (c) => (c.d(2) & 0xff) > 0x3f || (c.d(2) & 0x7fff) > 0xff);
refuse("LookupPrivilegeValue*", NO_PRIVILEGE, (c) => !/^Se\w+Privilege$/i.test(c.s(1)));
refuse("OpenDesktop*", NO_FILE, (c) => c.n(0) && !/^(?:default|winlogon|screen-saver|disconnect)$/i.test(c.s(0)));
refuse("OpenWindowStation*", NO_FILE, (c) => c.n(0) && !/^(?:winsta0|service-)/i.test(c.s(0)));
refuse("CryptAcquireContext*", NO_PROVIDER, (c) => !c.d(3) || c.d(3) > 24);
