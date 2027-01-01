const HOSTED = "%SystemRoot%\\system32\\svchost.exe -k ";
const TABLE = `
Appinfo|Application Information|20|3|4|netsvcs -p
AudioEndpointBuilder|Windows Audio Endpoint Builder|20|2|4|LocalSystemNetworkRestricted -p
Audiosrv|Windows Audio|10|2|4|LocalServiceNetworkRestricted -p
BFE|Base Filtering Engine|20|2|4|LocalServiceNoNetworkFirewall -p
BITS|Background Intelligent Transfer Service|20|3|4|netsvcs -p
BrokerInfrastructure|Background Tasks Infrastructure Service|20|2|4|DcomLaunch -p
CertPropSvc|Certificate Propagation|20|3|1|netsvcs
CoreMessagingRegistrar|CoreMessaging|20|2|4|LocalServiceNoNetwork -p
CryptSvc|Cryptographic Services|20|2|4|NetworkService -p
DcomLaunch|DCOM Server Process Launcher|20|2|4|DcomLaunch -p
Dhcp|DHCP Client|20|2|4|LocalServiceNetworkRestricted -p
DiagTrack|Connected User Experiences and Telemetry|10|2|4|utcsvc -p
Dnscache|DNS Client|20|2|4|NetworkService -p
DPS|Diagnostic Policy Service|20|2|4|LocalServiceNoNetwork -p
EventLog|Windows Event Log|20|2|4|LocalServiceNetworkRestricted -p
EventSystem|COM+ Event System|20|2|4|LocalService -p
FontCache|Windows Font Cache Service|20|2|4|LocalService -p
gpsvc|Group Policy Client|20|2|4|netsvcs -p
iphlpsvc|IP Helper|20|2|4|NetSvcs -p
KeyIso|CNG Key Isolation|20|3|4|=%SystemRoot%\\system32\\lsass.exe
LanmanServer|Server|20|2|4|netsvcs -p
LanmanWorkstation|Workstation|20|2|4|NetworkService -p
LSM|Local Session Manager|20|2|4|DcomLaunch -p
mpssvc|Windows Defender Firewall|20|2|4|LocalServiceNoNetworkFirewall -p
MSDTC|Distributed Transaction Coordinator|10|3|1|=%SystemRoot%\\System32\\msdtc.exe
msiserver|Windows Installer|10|3|1|=%systemroot%\\system32\\msiexec.exe /V
Netlogon|Netlogon|20|3|1|=%systemroot%\\system32\\lsass.exe
netprofm|Network List Service|20|3|4|LocalService -p
NlaSvc|Network Location Awareness|20|2|4|NetworkService -p
nsi|Network Store Interface Service|20|2|4|LocalService -p
PlugPlay|Plug and Play|20|3|4|DcomLaunch -p
Power|Power|20|2|4|DcomLaunch -p
ProfSvc|User Profile Service|20|2|4|netsvcs -p
RemoteRegistry|Remote Registry|20|4|1|localService -p
RpcEptMapper|RPC Endpoint Mapper|20|2|4|RPCSS -p
RpcSs|Remote Procedure Call (RPC)|20|2|4|rpcss -p
SamSs|Security Accounts Manager|20|2|4|=%SystemRoot%\\system32\\lsass.exe
Schedule|Task Scheduler|20|2|4|netsvcs -p
seclogon|Secondary Logon|20|3|1|netsvcs -p
SENS|System Event Notification Service|20|2|4|netsvcs -p
SharedAccess|Internet Connection Sharing (ICS)|20|3|1|netsvcs -p
ShellHWDetection|Shell Hardware Detection|20|2|4|netsvcs -p
Spooler|Print Spooler|110|2|4|=%SystemRoot%\\System32\\spoolsv.exe
StiSvc|Windows Image Acquisition (WIA)|10|3|1|imgsvc
SysMain|SysMain|20|2|4|LocalSystemNetworkRestricted -p
TermService|Remote Desktop Services|20|3|1|NetworkService
Themes|Themes|20|2|4|netsvcs -p
TrustedInstaller|Windows Modules Installer|10|3|1|=%SystemRoot%\\servicing\\TrustedInstaller.exe
UserManager|User Manager|20|2|4|netsvcs -p
VSS|Volume Shadow Copy|10|3|1|=%systemroot%\\system32\\vssvc.exe
W32Time|Windows Time|20|3|1|LocalService
WdiServiceHost|Diagnostic Service Host|20|3|4|LocalService -p
WinDefend|Microsoft Defender Antivirus Service|10|2|4|="C:\\Program Files\\Windows Defender\\MsMpEng.exe"
WinHttpAutoProxySvc|WinHTTP Web Proxy Auto-Discovery Service|20|3|4|LocalServiceNetworkRestricted -p
Winmgmt|Windows Management Instrumentation|20|2|4|netsvcs -p
WlanSvc|WLAN AutoConfig|10|2|4|LocalSystemNetworkRestricted -p
wscsvc|Security Center|20|2|4|LocalServiceNetworkRestricted -p
WSearch|Windows Search|10|2|4|=%systemroot%\\system32\\SearchIndexer.exe /Embedding
wuauserv|Windows Update|20|3|1|netsvcs -p
AFD|Ancillary Function Driver for Winsock|1|1|4|=\\SystemRoot\\system32\\drivers\\afd.sys
Beep|Beep|1|1|4|
disk|Disk Driver|1|0|4|=System32\\drivers\\disk.sys
FltMgr|FltMgr|2|0|4|=system32\\drivers\\fltmgr.sys
HTTP|HTTP Service|1|3|4|=system32\\drivers\\HTTP.sys
NDIS|NDIS System Driver|1|0|4|=system32\\drivers\\ndis.sys
Ntfs|Ntfs|2|3|4|
Null|Null|1|1|4|
Tcpip|TCP/IP Protocol Driver|1|0|4|=System32\\drivers\\tcpip.sys
volmgr|Volume Manager Driver|1|0|4|=System32\\drivers\\volmgr.sys`;
export const WINDOWS_SERVICES = TABLE.trim().split("\n").map((line) => {
  const [name, label, type, start, state, image] = line.trim().split("|");
  return { name, label, type: parseInt(type, 16), start: Number(start), state: Number(state), image: image.startsWith("=") ? image.slice(1) : image && HOSTED + image, account: parseInt(type, 16) < 16 ? "" : /^(?:LocalService|localService)/.test(image) ? "NT AUTHORITY\\LocalService" : /^(?:NetworkService|rpcss|RPCSS)/.test(image) ? "NT AUTHORITY\\NetworkService" : "LocalSystem" };
});
