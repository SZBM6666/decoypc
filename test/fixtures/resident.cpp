#include <windows.h>
#include <stdio.h>
#include <string.h>

static SERVICE_STATUS_HANDLE handle;
static SERVICE_STATUS state = { SERVICE_WIN32_OWN_PROCESS, SERVICE_START_PENDING, SERVICE_ACCEPT_STOP };

static DWORD WINAPI control(DWORD, DWORD, void *, void *) { return 0; }

static void WINAPI work(DWORD count, char **names) {
    handle = RegisterServiceCtrlHandlerExA(names[0], control, 0);
    state.dwCurrentState = SERVICE_RUNNING;
    SetServiceStatus(handle, &state);
    printf("service %s works, %lu\n", names[0], count);
}

static DWORD now(SC_HANDLE service) {
    SERVICE_STATUS_PROCESS found; DWORD size;
    QueryServiceStatusEx(service, SC_STATUS_PROCESS_INFO, (BYTE *)&found, sizeof found, &size);
    return found.dwCurrentState;
}

static void registry() {
    HKEY key, inner; DWORD number = 7, keys, values, longest, type, size, made;
    RegCreateKeyExW(HKEY_CURRENT_USER, L"Software\\Teapot\\Cups\\Blue", 0, 0, 0, KEY_ALL_ACCESS, 0, &inner, &made);
    RegCloseKey(inner);
    RegCreateKeyExA(HKEY_CURRENT_USER, "Software\\Teapot\\Cups\\Red", 0, 0, 0, KEY_ALL_ACCESS, 0, &inner, 0);
    RegCloseKey(inner);
    RegOpenKeyExA(HKEY_CURRENT_USER, "Software\\Teapot\\Cups", 0, KEY_ALL_ACCESS, &key);
    RegSetValueExW(key, L"Colour", 0, REG_SZ, (const BYTE *)L"green", 12);
    RegSetValueExA(key, "Count", 0, REG_DWORD, (const BYTE *)&number, 4);
    RegQueryInfoKeyA(key, 0, 0, 0, &keys, 0, 0, &values, &longest, 0, 0, 0);
    printf("made %lu keys %lu values %lu longest %lu\n", made, keys, values, longest);
    char name[64], text[64]; DWORD room;
    for (DWORD i = 0; room = sizeof name, !RegEnumKeyExA(key, i, name, &room, 0, 0, 0, 0); i++) printf("key %s %lu\n", name, room);
    for (DWORD i = 0; room = sizeof name, size = sizeof text, !RegEnumValueA(key, i, name, &room, 0, &type, (BYTE *)text, &size); i++) printf("value %s type %lu size %lu %s\n", name, type, size, type == REG_SZ ? text : "");
    size = 2;
    printf("small %ld\n", RegEnumValueA(key, 0, name, &(room = sizeof name), 0, 0, (BYTE *)text, &size));
    printf("missing value %ld", RegDeleteValueA(key, "Handle"));
    printf(" full key %ld", RegDeleteKeyA(HKEY_CURRENT_USER, "Software\\Teapot\\Cups"));
    printf(" tree %ld", RegDeleteTreeA(HKEY_CURRENT_USER, "Software\\Teapot"));
    printf(" again %ld\n", RegOpenKeyA(HKEY_CURRENT_USER, "Software\\Teapot\\Cups\\Red", &inner));
}

int main(int count, char **words) {
    SERVICE_TABLE_ENTRYA table[] = { { (char *)"TeaService", work }, { 0, 0 } };
    if (count > 1 && !strcmp(words[1], "service")) { StartServiceCtrlDispatcherA(table); puts("service ends"); return 0; }
    if (count > 1) { puts("started with Windows"); return 0; }
    registry();
    SC_HANDLE manager = OpenSCManagerA(0, 0, SC_MANAGER_ALL_ACCESS);
    DWORD needed = 0, found = 0, next = 0; BYTE room[4096];
    BOOL done; BOOL all = EnumServicesStatusA(manager, SERVICE_WIN32, SERVICE_STATE_ALL, (ENUM_SERVICE_STATUSA *)room, 2000, &needed, &found, &next);
    printf("list %d %lu more %d first %s\n", all, GetLastError(), needed > 0 && found > 10 && next == found, ((ENUM_SERVICE_STATUSA *)room)->lpServiceName);
    SC_HANDLE printer = OpenServiceA(manager, "spooler", SERVICE_ALL_ACCESS);
    QUERY_SERVICE_CONFIGA *config = (QUERY_SERVICE_CONFIGA *)room;
    done = QueryServiceConfigA(printer, config, 8, &needed);
    printf("printer %d %lu", done, GetLastError());
    done = QueryServiceConfigA(printer, config, sizeof room, &needed);
    printf(" %d start %lu %s, %s\n", done, config->dwStartType, config->lpDisplayName, config->lpServiceStartName);
    ControlService(printer, SERVICE_CONTROL_STOP, &state);
    for (int i = 0; i < 50 && now(printer) != SERVICE_STOPPED; i++) Sleep(100);
    printf("printer stopped %d", now(printer) == SERVICE_STOPPED);
    done = ControlService(printer, SERVICE_CONTROL_STOP, &state);
    printf(" again %d %lu\n", done, GetLastError());
    char own[MAX_PATH], line[MAX_PATH + 16];
    GetModuleFileNameA(0, own, MAX_PATH);
    CreateDirectoryA("C:\\Program Files\\Teapot", 0);
    CopyFileA(own, "C:\\Program Files\\Teapot\\teapot.exe", 0);
    sprintf(line, "\"C:\\Program Files\\Teapot\\teapot.exe\" service");
    SC_HANDLE tea = CreateServiceA(manager, "TeaService", "Tea Service", SERVICE_ALL_ACCESS, SERVICE_WIN32_OWN_PROCESS, SERVICE_DEMAND_START, SERVICE_ERROR_NORMAL, line, 0, 0, 0, 0, 0);
    done = CreateServiceA(manager, "teaservice", 0, 0, 16, 3, 1, line, 0, 0, 0, 0, 0) != 0;
    printf("twice %d %lu\n", done, GetLastError());
    printf("start %d", StartServiceA(tea, 0, 0));
    done = StartServiceA(tea, 0, 0);
    printf(" again %d %lu\n", done, GetLastError());
    fflush(stdout);
    Sleep(2000);
    ControlService(tea, SERVICE_CONTROL_STOP, &state);
    Sleep(2000);
    printf("deleted %d", DeleteService(tea));
    CloseServiceHandle(tea);
    done = OpenServiceA(manager, "TeaService", SERVICE_START) != 0;
    printf(" open %d %lu\n", done, GetLastError());
    CopyFileA(own, "C:\\Program Files\\Teapot\\kettle.exe", 0);
    RegSetKeyValueA(HKEY_CURRENT_USER, "Software\\Microsoft\\Windows\\CurrentVersion\\Run", "Teapot", REG_SZ, "\"C:\\Program Files\\Teapot\\kettle.exe\" quiet", 46);
    return 0;
}
