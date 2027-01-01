export const TEST_KEYS = new Set([
  "a40da80a59d170caa950cf15c18c454d47a39b26989d8b640ecd745ba71bf5dc",
  "c8a2e9bccf597c2fb6dc66bee293fc13f2fc47ec77bc6b2b0d52c11f51192ab8",
  "28bbfe4a7b97e74681dc55c2fbb6ccb8d6c74963733f6af6ae74d8c3a6e879fd",
  "465983f7791f2abeb43ea2cbdc7f21a8260b72bc08a55c839fc1a43bc741a81e",
]);

export const FAMILIES = [
  { name: "Metasploit", classes: ["com/metasploit/stage/"], need: ["Payload", "MainService"], count: 1 },
  { name: "AhMyth", classes: ["ahmyth/mine/king/ahmyth/"], need: ["MainService", "IOSocket", "ConnectionManager"], count: 1 },
  { name: "XploitSPY", classes: ["com/remote/app/"], need: ["MainService", "MicManager", "SMSManager", "ContactsManager", "IOSocket"], count: 3 },
  { name: "L3MON", classes: ["com/etechd/l3mon/"], need: ["AppInstaller", "AppList", "MainService"], count: 1 },
  { name: "Rafel RAT", classes: ["com/velociraptor/raptor/"], need: ["InternalService", "ForegroundService", "NotificationListener"], count: 1 },
  { name: "DogeRAT", classes: ["willi/fiend/"], need: ["MainService", "MainActivity", "Receiver/SmsReceiver"], count: 1 },
  { name: "AndroRAT", classes: ["com/example/reverseshell2/"], need: ["mainService", "controlPanel", "keypadListner", "broadcastReciever"], count: 2 },
  { name: "AndroRAT", classes: ["my/app/client/"], need: ["Client", "AlarmListener", "LauncherActivity"], count: 2 },
  { name: "SpyNote", classes: ["cmf0/c3b5bm90zq/patch/"], need: ["C7", "C4", "C11"], count: 1 },
  { name: "SpyNote", classes: ["com/android/tester/"], need: ["C7", "C4", "C11"], count: 3 },
];

const LIBRARIES = [
  ["360 Jiagu", /^libjiagu(?:_\w+)?\.so$/], ["SecNeo", /^libDexHelper(?:-x86|-x86_64)?\.so$|^libdexjni\w*\.so$|^libdatajar\.so$/],
  ["Bangcle", /^libsecexe\.so$|^libsecmain\.so$|^libSecShell(?:-x86)?\.so$/], ["Tencent Legu", /^libshell[ax]-[\w.]+\.so$/],
  ["Ijiami", /^libijmDataEncryption\.so$/], ["Baidu Protect", /^libbaiduprotect\.so$/], ["Nagain", /^libchaosvmp\.so$/],
  ["Alibaba Protect", /^libmobisec\.so$/], ["NetEase Yidun", /^lib(?:nesec|nshelper)\.so$/], ["Tencent TPRT", /^libtprt\.so$/], ["NP Manager", /^libnp(?:protect|vmp)\.so$/], ["AppSealing", /^libcovault(?:-appsec)?\.so$/],
  ["AppGuard", /^libAppGuard(?:-x86)?\.so$/], ["APKProtect", /^libAPKProtect\.so$/], ["DxShield", /^libdxbase\.so$/], ["AppSuit", /^libAppSuit\.so$/],
];
const FILES = [
  ["VDog", /^assets\/main000\/lib[hv]dog(?:-x86)?\.so$/],
  ["DexProtector", /^assets\/(?:dp\.(?:arm|x86)[\w.-]*\.so(?:\.dat)?|dp\.mp3|classes\d*\.dex\.dat)$/], ["Ijiami", /^assets\/(?:ijiami\.(?:dat|ajm)|IJMDal\.Data|ijm_lib\/)/],
  ["Bangcle", /^assets\/(?:secData0\.jar|bangcle)/], ["AppSealing", /^assets\/(?:appsealing|sealed1)\.dex$/], ["AppGuard", /^assets\/(?:appguard\/|classes\.sox$)/],
  ["APKProtect", /^assets\/apkprotect(?:\.bin|\/)/], ["Tencent Legu", /^assets\/(?:tosversion|0OO00l111l1l)$/],
];

export function findPacker(names) {
  for (const name of names) {
    const file = name.slice(name.lastIndexOf("/") + 1);
    const library = /^lib\/|^assets\//.test(name) && LIBRARIES.find(([, pattern]) => pattern.test(file));
    const match = library || FILES.find(([, pattern]) => pattern.test(name));
    if (match) return { name: match[0], file: name };
  }
  return null;
}

const BRANDS = [
  [/^whatsapp(?: messenger)?$/, "WhatsApp", ["com.whatsapp"]], [/^whatsapp business$/, "WhatsApp Business", ["com.whatsapp.w4b"]],
  [/^telegram$/, "Telegram", ["org.telegram."]], [/^instagram$/, "Instagram", ["com.instagram."]],
  [/^facebook(?: lite)?$/, "Facebook", ["com.facebook."]], [/^messenger$/, "Messenger", ["com.facebook."]],
  [/^tiktok$/, "TikTok", ["com.zhiliaoapp.musically", "com.ss.android.ugc."]], [/^youtube$/, "YouTube", ["com.google.android."]],
  [/^gmail$/, "Gmail", ["com.google.android."]], [/^(?:google )?chrome$/, "Google Chrome", ["com.android.chrome", "com.chrome.", "com.google.android."]],
  [/^google$/, "Google", ["com.google.android."]], [/^google (?:photos|maps|wallet|pay|messages|drive|translate|lens)$/, "a Google app", ["com.google.android."]],
  [/^google authenticator$/, "Google Authenticator", ["com.google.android."]], [/^microsoft authenticator$/, "Microsoft Authenticator", ["com.azure.authenticator"]],
  [/^snapchat$/, "Snapchat", ["com.snapchat."]], [/^signal$/, "Signal", ["org.thoughtcrime.securesms"]], [/^discord$/, "Discord", ["com.discord"]],
  [/^netflix$/, "Netflix", ["com.netflix."]], [/^spotify$/, "Spotify", ["com.spotify."]], [/^paypal$/, "PayPal", ["com.paypal."]],
  [/^revolut$/, "Revolut", ["com.revolut."]], [/^binance$/, "Binance", ["com.binance."]], [/^coinbase$/, "Coinbase", ["com.coinbase.", "org.toshi"]],
  [/^metamask$/, "MetaMask", ["io.metamask"]], [/^trust wallet$/, "Trust Wallet", ["com.wallet.crypto.trustapp"]],
  [/^amazon shopping$/, "Amazon Shopping", ["com.amazon."]], [/^roblox$/, "Roblox", ["com.roblox."]], [/^minecraft$/, "Minecraft", ["com.mojang."]],
  [/^opera mini$/, "Opera Mini", ["com.opera.mini."]], [/^opera(?: browser)?$/, "Opera", ["com.opera.browser"]], [/^(?:adobe )?flash player(?: 1\d(?:\.\d)?)?$/, "Adobe Flash Player", ["com.adobe."]], [/^skype$/, "Skype", ["com.skype."]],
  [/^chatgpt$/, "ChatGPT", ["com.openai."]], [/^viber$/, "Viber", ["com.viber."]], [/^phonepe$/, "PhonePe", ["com.phonepe."]], [/^paytm$/, "Paytm", ["net.one97."]],
];
const SYSTEM_NAMES = /^(?:google play(?: store| protect| services?| update)?|play (?:store|protect)|(?:google|chrome|android|system|security|software|whatsapp|play store) (?:security )?updat(?:e|er)|android system(?: webview)?|android security|system (?:service|services|framework|webview)|google services?(?: framework)?)$/;
const LOOKALIKES = new Map([..."аеорсухіјѕԁԛԝһӏѵАВЕКМНОРСТУХІЈЅοαινρυτκΑΒΕΖΗΙΚΜΝΟΡΤΥΧ"].map((letter, i) => [letter, "aeopcyxijsdqwhlvabekmhopctyxijsoaivputkabezhikmnoptyx"[i]]));

export function plainLabel(label) {
  return [...label.normalize("NFKC").replace(/[\p{Cf}\p{Mn}]/gu, "")].map((letter) => LOOKALIKES.get(letter) ?? letter).join("").toLowerCase().replace(/[®™©]/g, "").replace(/\s+/g, " ").trim();
}

export function findBrand(label, packageName) {
  const plain = plainLabel(label);
  const owned = (prefix) => (prefix.endsWith(".") ? packageName.startsWith(prefix) : packageName === prefix);
  const brand = BRANDS.find(([pattern]) => pattern.test(plain));
  if (brand) return { name: brand[1], genuine: brand[2].some(owned) };
  if (SYSTEM_NAMES.test(plain)) return { name: "a part of Android", system: true, genuine: /^(?:com\.google\.|com\.android\.|android$)/.test(packageName) };
  return null;
}

const OFFICIAL = /^(?:com\.whatsapp(?:\.w4b)?|org\.telegram\.messenger|com\.instagram\.android|com\.facebook\.(?:katana|orca|lite)|com\.google\.android\.(?:youtube|gm|gms|googlequicksearchbox|webview)|com\.android\.(?:chrome|vending)|com\.zhiliaoapp\.musically|com\.snapchat\.android|com\.discord|com\.netflix\.mediaclient|com\.spotify\.music|com\.paypal\.android\.p2pmobile|com\.revolut\.revolut|com\.binance\.dev|com\.coinbase\.android|io\.metamask|com\.wallet\.crypto\.trustapp|com\.roblox\.client|com\.mojang\.minecraftpe|com\.openai\.chatgpt)$/;
export const isOfficialName = (packageName) => OFFICIAL.test(packageName);

const REAL_LIBRARY = /^L(?:com\/google\/(?:android\/(?:gms|material|play|exoplayer2?|vending|datatransport|flexbox)|firebase|gson|protobuf|common|zxing|ads|errorprone|api|auto|mlkit|crypto|inject|thirdparty)|com\/android\/(?:volley|billingclient|installreferrer|tools|support)|android\/(?:support|arch))\//;
const PARTS = "accessibilityservice|accounts|adservices|animation|annotation|app|appwidget|arch|bluetooth|companion|content|credentials|database|databinding|ddm|devicelock|drm|filterfw|filterpacks|gesture|graphics|hardware|health|icu|inputmethodservice|location|media|metrics|mtp|net|nfc|opengl|os|permission|preference|print|printservice|privacysandbox|provider|renderscript|sax|se|security|service|speech|support|system|telecom|telephony|test|text|transition|util|view|webkit|widget|window";
export const ANDROID_PART = new RegExp(`^Landroid/(?:(?:${PARTS})/|[A-Z]\\w*;)`);
const BORROWED = /^(?:com\.google|com\.android|androidx?|google)\./;
export function ownHomes(manifest) {
  const homes = new Set();
  const { packageName = "", components = [], application = "" } = manifest ?? {};
  if (packageName) homes.add(packageName);
  for (const name of [application, ...components.map((c) => c.target || c.name)]) {
    if (!BORROWED.test(name) || /^androidx\./.test(name) || !name.includes(".")) continue;
    const type = `L${name.replaceAll(".", "/")};`;
    if (!REAL_LIBRARY.test(type) && !ANDROID_PART.test(type)) homes.add(name.split(".").slice(0, -1).join("."));
  }
  return [...homes].filter((home) => home.includes(".")).map((home) => `L${home.replace(/\./g, "/")}/`);
}
export const isLibraryClass = (type, homes = []) => (LIBRARY_CLASS.test(type) || ANDROID_PART.test(type)) && (REAL_LIBRARY.test(type) || !homes.some((home) => type.startsWith(home)));

export const LIBRARY_CLASS = /^L(?:androidx|kotlinx?|javax?|dalvik|okhttp3|okio|retrofit2|dagger|coil3?|butterknife|leakcanary|rx|j\$|org\/(?:apache|json|jetbrains|intellij|slf4j|bouncycastle|conscrypt|chromium|webrtc|xmlpull|w3c|greenrobot|koin|jsoup|osmdroid|mozilla|sqlite|libsdl|tensorflow|checkerframework|reactivestreams|joda|kodein|acra)|com\/(?:google|android|facebook|squareup|bumptech|airbnb|unity3d|jakewharton|github|fasterxml|microsoft|amazonaws|crashlytics|onesignal|applovin|ironsource|mapbox|afollestad|mikepenz|topjohnwu|adjust|appsflyer|huawei|heytap|vungle|chartboost|inmobi|mbridge|bytedance|tencent|alibaba|umeng|sentry)|io\/(?:reactivex|flutter|sentry|realm|ktor|noties|grpc|netty|coil|insert)|rikka|moe\/shizuku|net\/sqlcipher|dev\/(?:rikka|fluttercommunity|flutter)|de\/robv|scala|expo|cn\/jpush)\//;
