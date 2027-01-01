import { aesSeal } from "./tls.js";

const text = (s) => new TextEncoder().encode(s);
export const HOME = "C:\\Users\\demo";
export const LOCAL = `${HOME}\\AppData\\Local`;
export const ROAMING = `${HOME}\\AppData\\Roaming`;
const TOKEN = "MTAwMDAwMDAwMDAwMDAwMDAw.DECOY1.decoy-discord-token-000000000000000000";
export const MASTER_KEY = "REVDT1lfTUFTVEVSX0tFWQDECOYKEY32";

const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
export const sealed = (value) => { const nonce = text("decoynonce12"); return join(text("v10"), nonce, aesSeal(text(MASTER_KEY), nonce, text(value), new Uint8Array(0))); };

const PAGE = 4096;
const varint = (value) => { const out = [value & 127]; for (let n = Math.floor(value / 128); n; n = Math.floor(n / 128)) out.unshift((n & 127) | 128); return Uint8Array.from(out); };
function record(values) {
  const types = [], bodies = [];
  for (const value of values) {
    if (value === null) types.push(varint(0));
    else if (typeof value === "number") { const at = new Uint8Array(8); new DataView(at.buffer).setBigInt64(0, BigInt(value)); types.push(varint(6)); bodies.push(at); } else { const data = typeof value === "string" ? text(value) : value; types.push(varint(data.length * 2 + (typeof value === "string" ? 13 : 12))); bodies.push(data); }
  }
  const head = join(...types);
  return join(varint(head.length + 1), head, ...bodies);
}
function leaf(rows, first) {
  const page = new Uint8Array(PAGE), view = new DataView(page.buffer), top = first ? 100 : 0;
  let end = PAGE;
  rows.forEach((row, i) => { const body = record(row), cell = join(varint(body.length), varint(i + 1), body); end -= cell.length; page.set(cell, end); view.setUint16(top + 8 + i * 2, end); });
  page[top] = 13;
  view.setUint16(top + 3, rows.length); view.setUint16(top + 5, end);
  return page;
}
export function makeDatabase(tables) {
  const pages = tables.map(([, , rows]) => leaf(rows, false));
  const first = leaf(tables.map(([name, columns], i) => ["table", name, name, i + 2, `CREATE TABLE ${name} (${columns})`]), true), view = new DataView(first.buffer);
  first.set(text("SQLite format 3\0"));
  view.setUint16(16, PAGE); first.set([1, 1, 0, 64, 32, 32], 18);
  for (const [at, value] of [[24, 1], [28, pages.length + 1], [40, 1], [44, 4], [56, 1], [92, 1], [96, 3045000]]) view.setUint32(at, value);
  return join(first, ...pages);
}

const TIME = 13380000000000000 / 1000;
const LOGINS = "origin_url VARCHAR NOT NULL, action_url VARCHAR, username_element VARCHAR, username_value VARCHAR, password_element VARCHAR, password_value BLOB, submit_element VARCHAR, signon_realm VARCHAR NOT NULL, date_created INTEGER NOT NULL, blacklisted_by_user INTEGER NOT NULL, scheme INTEGER NOT NULL, times_used INTEGER, date_last_used INTEGER NOT NULL";
const COOKIES = "creation_utc INTEGER NOT NULL, host_key TEXT NOT NULL, top_frame_site_key TEXT NOT NULL, name TEXT NOT NULL, value TEXT NOT NULL, encrypted_value BLOB NOT NULL, path TEXT NOT NULL, expires_utc INTEGER NOT NULL, is_secure INTEGER NOT NULL, is_httponly INTEGER NOT NULL, last_access_utc INTEGER NOT NULL, has_expires INTEGER NOT NULL, is_persistent INTEGER NOT NULL, priority INTEGER NOT NULL, samesite INTEGER NOT NULL, source_scheme INTEGER NOT NULL, source_port INTEGER NOT NULL, last_update_utc INTEGER NOT NULL";
const loginRow = (site, marker) => [`https://${site}/login`, `https://${site}/login`, "email", `demo.${marker}@example.com`, "password", sealed(marker), "", `https://${site}/`, TIME, 0, 0, 5, TIME];
const logins = (marker) => makeDatabase([["meta", "key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR".replace(" UNIQUE PRIMARY KEY", ""), [["version", "39"]]], ["logins", LOGINS, ["mail.example.com", "bank.example.com", "shop.example.com"].map((site) => loginRow(site, marker))]]);
const cookieRow = (host, name, value, plain = "") => [TIME, host, "", name, plain, sealed(value), "/", TIME * 2, 1, 1, TIME, 1, 1, 1, 0, 2, 443, TIME];
const cookies = (marker) => makeDatabase([["cookies", COOKIES, [cookieRow(".example.com", "session", marker, marker), cookieRow(".roblox.com", ".ROBLOSECURITY", "_|WARNING:-DO-NOT-SHARE-THIS.--decoy-roblox-cookie"), cookieRow(".discord.com", "token", TOKEN)]]]);
const cards = (marker) => makeDatabase([["autofill", "name VARCHAR, value VARCHAR, value_lower VARCHAR, date_created INTEGER, date_last_used INTEGER, count INTEGER", [["email", "demo@example.com", "demo@example.com", TIME, TIME, 3]]], ["credit_cards", "guid VARCHAR, name_on_card VARCHAR, expiration_month INTEGER, expiration_year INTEGER, card_number_encrypted BLOB, date_modified INTEGER, origin VARCHAR, use_count INTEGER, use_date INTEGER, billing_address_id VARCHAR, nickname VARCHAR", [["00000000-0000-4000-8000-000000000000", marker, 4, 2030, sealed(`4000000000000002 ${marker}`), TIME, "https://example.com", 2, TIME, "", ""]]]]);
const history = (marker) => makeDatabase([["urls", "id INTEGER, url LONGVARCHAR, title LONGVARCHAR, visit_count INTEGER, typed_count INTEGER, last_visit_time INTEGER, hidden INTEGER", [[1, `https://example.com/${marker}`, "Example", 4, 2, TIME, 0]]]]);

const CHROME = `${LOCAL}\\Google\\Chrome\\User Data`, EDGE = `${LOCAL}\\Microsoft\\Edge\\User Data`, BRAVE = `${LOCAL}\\BraveSoftware\\Brave-Browser\\User Data`, VIVALDI = `${LOCAL}\\Vivaldi\\User Data`, OPERA = `${ROAMING}\\Opera Software\\Opera Stable`, OPERA_GX = `${ROAMING}\\Opera Software\\Opera GX Stable`;
const FIREFOX = `${ROAMING}\\Mozilla\\Firefox\\Profiles\\demo.default-release`;
const EXTENSIONS = "Default\\Local Extension Settings";
const inside = (folders, ...names) => folders.flatMap((folder) => names.map((name) => `${folder}\\${name}`));
const NOTES = ["Desktop\\passwords.txt", "Documents\\bank.txt", "Documents\\homework.docx", "Pictures\\family.jpg", "Desktop\\jelszavak.txt", "Desktop\\Passwörter.txt", "Desktop\\contraseñas.txt", "Documents\\mots de passe.txt", "Documents\\пароли.txt", "Documents\\seed phrase.txt", "Documents\\2fa backup codes.txt", "Documents\\Personal\\passport scan.pdf", "Documents\\Work\\contract.docx", "Documents\\Work\\invoices 2026.xlsx", "Pictures\\Holiday\\beach.jpg", "Downloads\\bank statement.pdf", "Documents\\letter.doc", "Documents\\budget.xls", "Music\\favourite song.mp3", "Videos\\birthday.mp4"];

const LIST = () => [
  { id: "browser-passwords", label: "saved browser passwords", marker: "decoy-chrome-password", paths: inside([CHROME, EDGE], "Default\\Login Data"), body: logins("decoy-chrome-password") },
  { id: "opera", label: "passwords saved in Opera", marker: "decoy-opera-password", paths: inside([OPERA, OPERA_GX], "Login Data", "Default\\Login Data"), body: logins("decoy-opera-password") },
  { id: "brave", label: "passwords saved in Brave", marker: "decoy-brave-password", paths: inside([BRAVE], "Default\\Login Data"), body: logins("decoy-brave-password") },
  { id: "vivaldi", label: "passwords saved in Vivaldi", marker: "decoy-vivaldi-password", paths: inside([VIVALDI], "Default\\Login Data"), body: logins("decoy-vivaldi-password") },
  { id: "browser-key", label: "the key that unlocks saved browser passwords", marker: "REVDT1lfTUFTVEVSX0tFWQ", paths: inside([CHROME, EDGE, BRAVE, VIVALDI, OPERA, OPERA_GX], "Local State"), body: `{"os_crypt":{"encrypted_key":"RFBBUElERUNPWV9NQVNURVJfS0VZ","note":"REVDT1lfTUFTVEVSX0tFWQ"},"profile":{"info_cache":{"Default":{"name":"Demo"}}}}` },
  { id: "cookies", label: "browser cookies", marker: "decoy-session-cookie", paths: [...inside([CHROME, EDGE, BRAVE, VIVALDI], "Default\\Network\\Cookies", "Default\\Cookies"), ...inside([OPERA, OPERA_GX], "Network\\Cookies", "Default\\Network\\Cookies", "Cookies")], body: cookies("decoy-session-cookie") },
  { id: "cards", label: "saved bank cards", marker: "decoy-bank-card", paths: [...inside([CHROME, EDGE, BRAVE, VIVALDI], "Default\\Web Data"), ...inside([OPERA, OPERA_GX], "Web Data")], body: cards("decoy-bank-card") },
  { id: "history", label: "your browsing history", marker: "decoy-visited-page", paths: [...inside([CHROME, EDGE, BRAVE, VIVALDI], "Default\\History"), ...inside([OPERA, OPERA_GX], "History")], body: history("decoy-visited-page") },
  { id: "firefox", label: "saved Firefox passwords", marker: "decoy-firefox-login", paths: inside([FIREFOX], "logins.json", "key4.db"), body: `{"nextId":2,"logins":[{"id":1,"hostname":"https://example.com","encryptedUsername":"decoy-firefox-login","encryptedPassword":"decoy-firefox-login"}]}` },
  { id: "firefox-cookies", label: "Firefox cookies", marker: "decoy-firefox-cookie", paths: inside([FIREFOX], "cookies.sqlite"), body: makeDatabase([["moz_cookies", "id INTEGER, originAttributes TEXT, name TEXT, value TEXT, host TEXT, path TEXT, expiry INTEGER, lastAccessed INTEGER, creationTime INTEGER, isSecure INTEGER, isHttpOnly INTEGER", [[1, "", "session", "decoy-firefox-cookie", ".example.com", "/", 1900000000, TIME, TIME, 1, 1]]]]) },
  { id: "discord", label: "your Discord login", marker: TOKEN, paths: inside(["discord", "discordcanary", "discordptb"].map((name) => `${ROAMING}\\${name}`), "Local Storage\\leveldb\\000005.ldb", "Local State"), body: `token"${TOKEN}" "dQw4w9WgXcQ:${btoa(String.fromCharCode(...sealed(TOKEN)))}" {"os_crypt":{"encrypted_key":"RFBBUElERUNPWV9NQVNURVJfS0VZ"}}` },
  { id: "wallet", label: "a crypto wallet", marker: "decoy-wallet-seed", paths: [...inside([ROAMING], "Exodus\\exodus.wallet\\seed.seco", "Electrum\\wallets\\default_wallet", "Bitcoin\\wallet.dat", "Ethereum\\keystore\\UTC--2025-01-01T00-00-00.000Z--demo", "atomic\\Local Storage\\leveldb\\000003.log")], body: "decoy-wallet-seed abandon abandon abandon" },
  { id: "metamask", label: "your MetaMask wallet", marker: "decoy-metamask-vault", paths: inside([CHROME, BRAVE, EDGE], `${EXTENSIONS}\\nkbihfbeogaeaoehlefnkodbefgpgknn\\000003.log`), body: `{"KeyringController":{"vault":"{\\"data\\":\\"decoy-metamask-vault\\",\\"iv\\":\\"AAAA\\",\\"salt\\":\\"AAAA\\"}"}}` },
  { id: "phantom", label: "your Phantom wallet", marker: "decoy-phantom-vault", paths: inside([CHROME, BRAVE, EDGE], `${EXTENSIONS}\\bfnaelmomeimhlpmgjnjophhpkkoljpa\\000003.log`), body: `{"encryptedKey":{"digest":"sha256","encrypted":"decoy-phantom-vault"}}` },
  { id: "telegram", label: "your Telegram session", marker: "decoy-telegram-session", paths: inside([`${ROAMING}\\Telegram Desktop\\tdata`], "key_datas", "D877F783D5D3EF8Cs", "D877F783D5D3EF8C\\maps"), body: "TDF$decoy-telegram-session" },
  { id: "steam", label: "your Steam session", marker: "decoy-steam-account", paths: inside(["C:\\Program Files (x86)\\Steam"], "config\\loginusers.vdf", "config\\config.vdf", "ssfn1234567890123456789"), body: `"users"{"76561190000000000"{"AccountName""decoy-steam-account"}}` },
  { id: "minecraft", label: "your Minecraft login", marker: "decoy-minecraft-token", paths: inside([`${ROAMING}\\.minecraft`], "launcher_accounts.json", "launcher_profiles.json", "launcher_accounts_microsoft_store.json", "launcher_msa_credentials.bin"), body: `{"accounts":{"demo":{"accessToken":"decoy-minecraft-token"}}}` },
  { id: "lunar", label: "your Lunar Client login", marker: "decoy-lunar-token", soft: true, launcher: true, paths: inside([`${HOME}\\.lunarclient\\settings\\game`], "accounts.json"), body: `{"activeAccountLocalId":"demo","accounts":{"demo":{"accessToken":"decoy-lunar-token","username":"Player482"}}}` },
  { id: "prism", label: "your Prism Launcher login", marker: "decoy-prism-token", soft: true, launcher: true, paths: inside(["PrismLauncher", "PolyMC", "MultiMC"].map((name) => `${ROAMING}\\${name}`), "accounts.json"), body: `{"accounts":[{"active":true,"type":"MSA","profile":{"name":"Player482"},"ygg":{"token":"decoy-prism-token"}}],"formatVersion":3}` },
  { id: "feather", label: "your Feather login", marker: "decoy-feather-token", soft: true, launcher: true, paths: inside([`${ROAMING}\\.feather`], "accounts.json"), body: `{"accounts":[{"name":"Player482","accessToken":"decoy-feather-token"}]}` },
  { id: "atlauncher", label: "your ATLauncher login", marker: "decoy-atlauncher-token", soft: true, launcher: true, paths: inside([`${ROAMING}\\ATLauncher\\configs`], "accounts.json"), body: `[{"username":"Player482","accessToken":"decoy-atlauncher-token"}]` },
  { id: "badlion", label: "your Badlion Client login", marker: "decoy-badlion-token", soft: true, launcher: true, paths: inside([`${ROAMING}\\Badlion Client`], "accounts.json"), body: `{"accounts":{"demo":{"accessToken":"decoy-badlion-token"}}}` },
  { id: "tlauncher", label: "your TLauncher login", marker: "decoy-tlauncher-token", soft: true, launcher: true, paths: inside([`${ROAMING}\\.minecraft`, `${ROAMING}\\.tlauncher`], "TlauncherProfiles.json"), body: `{"accounts":{"demo":{"username":"Player482","accessToken":"decoy-tlauncher-token"}}}` },
  { id: "modrinth", label: "your Modrinth App login", marker: "decoy-modrinth-token", soft: true, launcher: true, paths: inside([`${ROAMING}\\ModrinthApp`, `${ROAMING}\\com.modrinth.theseus`], "app.db"), body: makeDatabase([["minecraft_users", "uuid TEXT, active INTEGER, username TEXT, access_token TEXT, refresh_token TEXT, expires INTEGER", [["0a1b2c3d", 1, "Player482", "decoy-modrinth-token", "decoy-modrinth-token", 1900000000]]]]) },
  { id: "roblox", label: "your Roblox login", marker: "decoy-roblox-cookie", paths: inside([`${LOCAL}\\Roblox\\LocalStorage`], "RobloxCookies.dat"), body: `{"CookiesVersion":"1","CookiesData":"#HttpOnly_.roblox.com\\tTRUE\\t/\\tTRUE\\t0\\t.ROBLOSECURITY\\tdecoy-roblox-cookie"}` },
  { id: "epic", label: "your Epic Games login", marker: "decoy-epic-login", soft: true, paths: inside([`${LOCAL}\\EpicGamesLauncher\\Saved\\Config\\Windows`], "GameUserSettings.ini"), body: "[RememberMe]\r\nEnable=True\r\nData=decoy-epic-login\r\n" },
  { id: "riot", label: "your Riot Games login", marker: "decoy-riot-login", soft: true, paths: inside([`${LOCAL}\\Riot Games\\Riot Client\\Data`], "RiotGamesPrivateSettings.yaml"), body: "riot-login:\r\n    persist:\r\n        session:\r\n            cookies:\r\n            -   name: \"ssid\"\r\n                value: \"decoy-riot-login\"\r\n" },
  { id: "battlenet", label: "your Battle.net login", marker: "decoy-battlenet-login", soft: true, paths: inside([`${ROAMING}\\Battle.net`], "Battle.net.config"), body: `{"Client":{"SavedAccountNames":"decoy-battlenet-login@example.com"}}` },
  { id: "ubisoft", label: "your Ubisoft login", marker: "decoy-ubisoft-login", soft: true, paths: inside([`${LOCAL}\\Ubisoft Game Launcher`], "users.dat", "settings.yaml"), body: "decoy-ubisoft-login" },
  { id: "filezilla", label: "passwords saved in FileZilla", marker: "ZGVjb3ktZmlsZXppbGxh", paths: inside([`${ROAMING}\\FileZilla`], "recentservers.xml", "sitemanager.xml"), body: `<?xml version="1.0"?><FileZilla3><RecentServers><Server><Host>ftp.example.com</Host><Port>21</Port><User>demo</User><Pass encoding="base64">ZGVjb3ktZmlsZXppbGxh</Pass></Server></RecentServers></FileZilla3>` },
  { id: "winscp", label: "passwords saved in WinSCP", marker: "decoy-winscp-login", soft: true, paths: inside([ROAMING], "WinSCP.ini"), body: "[Sessions\\demo@ftp.example.com]\r\nHostName=ftp.example.com\r\nUserName=decoy-winscp-login\r\nPassword=A35C\r\n" },
  { id: "aws", label: "your Amazon cloud keys", marker: "decoy-aws-secret", soft: true, paths: inside([`${HOME}\\.aws`], "credentials"), body: "[default]\r\naws_access_key_id = AKIADECOYDECOYDECOY0\r\naws_secret_access_key = decoy-aws-secret\r\n" },
  { id: "npm", label: "your npm login", marker: "decoy-npm-token", soft: true, paths: inside([HOME], ".npmrc"), body: "//registry.npmjs.org/:_authToken=decoy-npm-token\r\n" },
  { id: "git", label: "your Git login", marker: "decoy-git-token", soft: true, paths: inside([HOME], ".git-credentials"), body: "https://demo:decoy-git-token@github.com\r\n" },
  { id: "env", label: "secret keys of a project", marker: "decoy-env-secret", soft: true, paths: inside([`${HOME}\\Documents\\project`, `${HOME}\\Desktop\\website`], ".env"), body: "DATABASE_URL=postgres://demo:decoy-env-secret@localhost/demo\r\nAPI_KEY=decoy-env-secret\r\n" },
  { id: "project", label: "secret keys of a project", marker: "decoy-project-secret", soft: true, paths: inside([`${HOME}\\Documents\\project`], "creds.json", "credentials.json", "session\\creds.json", "auth.json", "wallet.json"), body: `{"noiseKey":{"private":"decoy-project-secret"},"privateKey":"decoy-project-secret","password":"decoy-project-secret"}` },
  { id: "keepass", label: "a password manager vault", marker: "decoy-password-vault", paths: [`${HOME}\\Documents\\Passwords.kdbx`, `${ROAMING}\\Bitwarden\\data.json`, `${LOCAL}\\1Password\\data\\1password.sqlite`], body: "\u0003decoy-password-vault" },
  { id: "vpn", label: "your VPN settings", marker: "decoy-vpn-config", soft: true, paths: [`${HOME}\\OpenVPN\\config\\home.ovpn`, `${LOCAL}\\NordVPN\\NordVPN.exe_demo\\1.0.0.0\\user.config`, `${LOCAL}\\ProtonVPN\\ProtonVPN.exe_demo\\1.0.0.0\\user.config`], body: "<setting name=\"Username\"><value>decoy-vpn-config</value></setting>" },
  { id: "mail", label: "your saved e-mail", marker: "decoy-mail-box", soft: true, paths: [`${ROAMING}\\Thunderbird\\Profiles\\demo.default-release\\logins.json`, `${ROAMING}\\Thunderbird\\Profiles\\demo.default-release\\prefs.js`, `${LOCAL}\\Microsoft\\Outlook\\demo@example.com.ost`, `${HOME}\\Documents\\Outlook Files\\Outlook.pst`], body: "!BDN decoy-mail-box demo@example.com" },
  { id: "documents", label: "personal files", marker: "decoy-password-note", paths: inside([HOME], ...NOTES), body: "decoy-password-note" },
  { id: "ssh", label: "your SSH key", marker: "decoy-ssh-key", paths: inside([`${HOME}\\.ssh`], "id_rsa", "id_ed25519"), body: "-----BEGIN OPENSSH PRIVATE KEY-----\ndecoy-ssh-key" },
];
const GAME_LOGIN = /(?:^|\.)(?:mojang\.com|minecraftservices\.com|minecraft\.net|xboxlive\.com|live\.com|microsoftonline\.com)$/i;
export const DECOYS = LIST().map((decoy) => ({ ...decoy, home: decoy.launcher || decoy.id === "minecraft" ? GAME_LOGIN : null, data: typeof decoy.body === "string" ? text(decoy.body) : decoy.body }));
