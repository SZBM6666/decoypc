const KNOWN = [
  "Microsoft Corporation", "Google LLC", "Google Inc", "Mozilla Corporation", "Apple Inc.", "Valve Corp.", "Valve", "Adobe Inc.", "Adobe Systems Incorporated",
  "NVIDIA Corporation", "Intel Corporation", "Intel(R) Corporation", "Advanced Micro Devices, Inc.", "Advanced Micro Devices Inc.", "Epic Games Inc.", "Epic Games, Inc.", "Discord Inc.", "Spotify AB",
  "Oracle America, Inc.", "Logitech Inc", "Dropbox, Inc", "Zoom Video Communications, Inc.", "Zoom Communications, Inc.", "Roblox Corporation", "Electronic Arts, Inc.", "Ubisoft Entertainment", "Blizzard Entertainment, Inc.",
  "Riot Games, Inc.", "Rockstar Games, Inc.", "Python Software Foundation", "OpenJS Foundation", "JetBrains s.r.o.", "GitHub, Inc.", "Docker Inc", "VMware, Inc.", "Cisco Systems, Inc.", "Realtek Semiconductor Corp.",
  "HP Inc.", "Dell Inc", "Dell Technologies Inc.", "Lenovo", "ASUSTeK COMPUTER INC.", "Samsung Electronics Co., Ltd.", "Sony Interactive Entertainment LLC", "Amazon.com Services LLC", "Slack Technologies, LLC", "Opera Norway AS",
  "Brave Software, Inc.", "Proton AG", "Mullvad VPN AB", "VideoLAN", "Notepad++", "Igor Pavlov", "OBS Project, LLC", "The Document Foundation", "WhatsApp LLC", "Telegram FZ-LLC",
];
const SIGNS_FOR_OTHERS = /Hardware Compatibility|3rd Party|Third Party/i;
const plain = (text) => text.toLowerCase().replace(/\((?:r|tm|c)\)/g, "").replace(/\b(?:inc|incorporated|llc|ltd|limited|corp|corporation|gmbh|co|company|ab|ag|sa|s\.r\.o|foundation)\b\.?/g, "").replace(/[^a-z0-9]+/g, "");
const NAMES = new Set(KNOWN.map((name) => name.toLowerCase()));
const PLAIN_NAMES = new Map(KNOWN.map((name) => [plain(name), name]).filter(([key]) => key.length >= 4));

export const organisationOf = (certificate) => /(?:^|, )O=(.*?)(?:, (?:[A-Z]{1,20}|[\d.]+)=|$)/.exec(certificate?.subject ?? "")?.[1]?.replace(/^"|"$/g, "") ?? "";
export const isKnownPublisher = (certificate) => NAMES.has(organisationOf(certificate).toLowerCase()) && !SIGNS_FOR_OTHERS.test(certificate.name);
export const famousName = (text) => PLAIN_NAMES.get(plain(text ?? "")) ?? null;
