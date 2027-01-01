const HOSTS = new Map([
  ["www.python.org", /^\/ftp\/python\//], ["bootstrap.pypa.io", /^\//], ["nodejs.org", /^\/(?:dist|download)\//],
  ["download.microsoft.com", /^\/download\//], ["go.microsoft.com", /^\/fwlink\/?$/i], ["aka.ms", /^\/[\w.\/-]+$/], ["dot.net", /^\/v1\//], ["download.visualstudio.microsoft.com", /^\//], ["builds.dotnet.microsoft.com", /^\//], ["update.code.visualstudio.com", /^\//], ["download.windowsupdate.com", /^\//], ["catalog.s.download.windowsupdate.com", /^\/[cd]\/msdownload\/update\//], ["dist.nuget.org", /^\/win-x86-commandline\//],
  ["www.7-zip.org", /^\/a\//], ["7-zip.org", /^\/a\//], ["www.gyan.dev", /^\/ffmpeg\/builds\//], ["dl.google.com", /^\//], ["go.dev", /^\/dl\//], ["cygwin.com", /^\/setup-x86(?:_64)?\.exe$/], ["www.cygwin.com", /^\/setup-x86(?:_64)?\.exe$/], ["cygwin.org", /^\/setup-x86(?:_64)?\.exe$/], ["www.apple.com", /^\/itunes\/download\/win(?:32|64)$/], ["repo.anaconda.com", /^\/(?:miniconda|archive)\//],
  ["downloads.apache.org", /^\//], ["archive.apache.org", /^\/dist\//], ["dlcdn.apache.org", /^\//], ["download.oracle.com", /^\//], ["api.adoptium.net", /^\/v3\//], ["download.mozilla.org", /^\/$/], ["download-installer.cdn.mozilla.net", /^\/pub\//], ["ftp.mozilla.org", /^\/pub\/(?:firefox|thunderbird)\/releases\//],
  ["download.docker.com", /^\//], ["desktop.docker.com", /^\//], ["static.rust-lang.org", /^\//], ["win.rustup.rs", /^\//], ["download.jetbrains.com", /^\//], ["releases.hashicorp.com", /^\//], ["cmake.org", /^\/files\//], ["get.videolan.org", /^\/vlc\//],
]);
const SETUPS = new Map([
  ["chocolatey.org", /^\/install\.ps1$/], ["www.chocolatey.org", /^\/install\.ps1$/], ["community.chocolatey.org", /^\/install\.ps1$/], ["scoop.sh", /^\/$/], ["get.scoop.sh", /^\/$/], ["astral.sh", /^\/(?:uv|ruff)\/(?:[\w.-]+\/)?install\.(?:ps1|sh)$/],
  ["bun.sh", /^\/install(?:\.ps1)?$/], ["bun.com", /^\/install(?:\.ps1)?$/], ["deno.land", /^\/(?:x\/install\/)?install\.(?:ps1|sh)$/], ["get.pnpm.io", /^\/install\.(?:ps1|sh|js)$/], ["ohmyposh.dev", /^\/install\.(?:ps1|sh)$/],
]);
const TEAMS = new Set(["microsoft", "azure", "powershell", "dotnet", "git-for-windows", "python", "nodejs", "docker", "moby", "golang", "rust-lang", "scoopinstaller", "chocolatey", "oven-sh", "denoland", "astral-sh", "jandedobbeleer", "aws", "hashicorp", "homebrew", "nvm-sh"]);
const RELEASE = /^\/([\w.-]+)\/[\w.-]+\/releases\/(?:latest\/download|download\/[\w.+-]+)\/[\w.+-]+$/, MAIN_TEXT = /^\/([\w.-]+)\/[\w.-]+\/(?:[Mm]ain|[Mm]aster|HEAD|v\d+(?:\.\d+)+)\/[\w.\/ +-]+$/;

function placeOf(address) {
  const given = /^(?:https?:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(\/[^?#]*)?(?:[?#].*)?$/i.exec(String(address ?? "").trim());
  if (!given || /[\\\s\0-\x1f\x7f]/.test(given[0])) return null;
  try {
    const path = decodeURIComponent(given[2] ?? "/"), host = given[1].toLowerCase();
    if (/[%\\\0-\x1f\x7f]|\/\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(path) || new URL(`https://${given[1]}`).hostname !== host) return null;
    return { host, path };
  } catch { return null; }
}
const listed = (list, place) => Boolean(place && list.get(place.host)?.test(place.path));

export const isSetup = (address) => listed(SETUPS, placeOf(address));
export function isOfficial(address) {
  const place = placeOf(address);
  if (listed(HOSTS, place) || listed(SETUPS, place)) return true;
  const team = place && ({ "github.com": RELEASE, "raw.githubusercontent.com": MAIN_TEXT })[place.host]?.exec(place.path)?.[1];
  return Boolean(team) && TEAMS.has(team.toLowerCase());
}
export function isProject(address) {
  const place = placeOf(address);
  return place?.host === "github.com" && RELEASE.test(place.path);
}
