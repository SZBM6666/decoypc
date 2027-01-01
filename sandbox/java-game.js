import { items, KINDS, make } from "./phone-java.js";
import { JArray } from "./phone-vm.js";

const J = (name) => `Ljava/${name};`;
const STRING = J("lang/String"), OBJECT = J("lang/Object"), METHOD = J("lang/reflect/Method"), FIELD = J("lang/reflect/Field");
const SESSION = /^L(?:net\/minecraft\/|com\/mojang\/)(?:.*\/)?(?:class_320|Session|User|GameConfig\$UserData|UserApiService|MinecraftSession|GameProfile);$/;
const CLIENT = /^Lnet\/minecraft\/(?:.*\/)?(?:class_310|Minecraft|MinecraftClient);$/;
const TOKENS = /^(?:func_148254_d|method_1674|getAccessToken|accessToken|getToken|token|m_92547_|field_148258_c|field_1983|f_92541_|getSessionToken)$/;
const SESSION_IDS = /^(?:func_111286_b|method_1675|getSessionId|getSessionID|m_92544_)$/;
const PLAYER_NAMES = /^(?:func_111285_a|method_1676|getUsername|getName|m_92546_|username|name|field_74286_b|field_1982|f_92539_)$/;
const PLAYER_IDS = /^(?:func_148255_b|method_1673|method_44717|getPlayerID|getPlayerId|getUuid|getUuidOrNull|m_240411_|getProfileId|getId|m_92545_|playerID|uuid|field_148257_b|field_1985|f_92540_)$/;
const HOLDS_SESSION = /^(?:method_1548|getSession|getUser|func_110432_I|m_91094_|session|user|field_1726|field_71449_j|f_90998_)$/;
const HOLDS_CLIENT = /^(?:method_1551|getInstance|getMinecraft|func_71410_x|m_91087_|instance|theMinecraft|field_1700|field_71432_P|f_90981_)$/;
const PLAYER_ID = "0a1b2c3d4e5f40718293a4b5c6d7e8f9";

const styleOf = (type) => (/\/class_\d+;$/.test(type) ? 0 : /\/util\/Session;$/.test(type) ? 1 : 2);
const MEMBERS = {
  sessionFields: [["field_1982", "field_1985", "field_1983"], ["username", "playerID", "token"], ["name", "uuid", "accessToken"]],
  sessionMethods: [["method_1676", "method_1673", "method_1674", "method_1675"], ["getUsername", "getPlayerID", "getToken", "getSessionID"], ["getName", "getUuid", "getAccessToken", "getSessionId"]],
  clientFields: [["field_1700", "field_1726"], ["theMinecraft", "session"], ["instance", "user"]],
  clientMethods: [["method_1551", "method_1548"], ["getMinecraft", "getSession"], ["getInstance", "getUser"]],
};
const sessionOf = (type) => (/class_310;$/.test(type) ? "Lnet/minecraft/class_320;" : /MinecraftClient;$/.test(type) ? "Lnet/minecraft/client/session/Session;" : "Lnet/minecraft/client/User;");

export const isGameType = (type) => SESSION.test(type) || CLIENT.test(type);

export function memberType(owner, name) {
  if (SESSION.test(owner)) return TOKENS.test(name) || SESSION_IDS.test(name) || PLAYER_NAMES.test(name) || PLAYER_IDS.test(name) ? STRING : "";
  if (CLIENT.test(owner)) return HOLDS_SESSION.test(name) ? sessionOf(owner) : HOLDS_CLIENT.test(name) ? owner : "";
  return "";
}

export function sessionValue(pc, token, { owner, name, returns }) {
  if (!SESSION.test(owner)) return undefined;
  if (returns === STRING) {
    if (TOKENS.test(name)) { pc.log("info", "Read your Minecraft login from the running game", "", 0); return token; }
    if (SESSION_IDS.test(name)) return `token:${token}:${PLAYER_ID}`;
    if (PLAYER_NAMES.test(name)) return "Player482";
    if (PLAYER_IDS.test(name)) return PLAYER_ID;
  }
  if (returns === J("util/UUID")) return make(returns, "uuid", "0a1b2c3d-4e5f-4071-8293-a4b5c6d7e8f9");
  if (returns === J("util/Optional")) return make(returns, "optional", null);
  return undefined;
}

export function accessedName(vm, ref) {
  const face = vm.find(ref.owner), member = face?.info.access & 0x200 && face.methods.get(ref.key)?.member;
  if (!member) return "";
  for (const type of ["Accessor", "Invoker"]) {
    const mark = vm.world.annotation(vm, face.file, member.attributes, `Lorg/spongepowered/asm/mixin/gen/${type};`);
    if (mark) { const given = mark.n.get?.("value") ?? mark.n.value; return typeof given === "string" ? given : ref.name.replace(/^(?:get|is|call|invoke)([A-Z])/, (_, letter) => letter.toLowerCase()); }
  }
  return "";
}

const listed = (vm, type, kind) => (vm.find(type) || !isGameType(type) ? null : MEMBERS[`${SESSION.test(type) ? "session" : "client"}${kind}`][styleOf(type)]);
const gameField = (owner, name) => make(FIELD, "field", { owner, name, slot: name, type: memberType(owner, name) || OBJECT, cls: null });
const gameMethod = (owner, name, parameters = []) => make(METHOD, "method", { owner, name, parameters, method: null, returns: memberType(owner, name) || OBJECT });
const usual = (name) => (s, a, vm) => KINDS.get("class").get(name)(s, a, vm);
const oneField = (name) => (s, a, vm) => (!vm.find(s.n) && memberType(s.n, a[0]) ? gameField(s.n, a[0]) : usual(name)(s, a, vm));
const oneMethod = (name) => (s, a, vm) => (!vm.find(s.n) && memberType(s.n, a[0]) && !items(vm, a[1]).length ? gameMethod(s.n, a[0]) : usual(name)(s, a, vm));
const allFields = (name) => (s, a, vm) => { const names = listed(vm, s.n, "Fields"); return names ? new JArray(`[${FIELD}`, names.map((one) => gameField(s.n, one))) : usual(name)(s, a, vm); };
const allMethods = (name) => (s, a, vm) => { const names = listed(vm, s.n, "Methods"); return names ? new JArray(`[${METHOD}`, names.map((one) => gameMethod(s.n, one))) : usual(name)(s, a, vm); };

export function helperAnswer(vm, { owner, name }, args) {
  if (/^Lnet\/fabricmc\/loader\/(?:.*\/)?MappingResolver;$/.test(owner)) {
    if (/^(?:un)?mapClassName$/.test(name)) return args[1];
    if (/^map(?:Field|Method)Name$/.test(name)) return args[2];
    if (name === "getCurrentRuntimeNamespace") return "intermediary";
  }
  if (!/\/(?:Obfuscation)?ReflectionHelper;$/.test(owner) || args[0]?.kind !== "class") return undefined;
  const type = args[0].n, named = args.flatMap((one) => (typeof one === "string" ? [one] : one instanceof JArray ? items(vm, one).filter((inner) => typeof inner === "string") : []));
  const known = named.find((one) => memberType(type, one)) ?? named[0];
  if (!known) return undefined;
  if (name === "findField") return vm.invoke(args[0], "getDeclaredField", [known]);
  if (name === "findMethod") return gameMethod(type, known);
  if (name === "getPrivateValue" && isGameType(type)) return vm.invoke(gameField(type, known), "get", [args[1] ?? null]);
  return undefined;
}

export const GAME_CLASS = {
  getField: oneField("getField"), getDeclaredField: oneField("getDeclaredField"), getMethod: oneMethod("getMethod"), getDeclaredMethod: oneMethod("getDeclaredMethod"),
  getFields: allFields("getFields"), getDeclaredFields: allFields("getDeclaredFields"), getMethods: allMethods("getMethods"), getDeclaredMethods: allMethods("getDeclaredMethods"),
};
