const KITS = [
  { name: "Flutter", screen: /^Lio\/flutter\//, files: [/^lib\/[^/]+\/libflutter\.so$/, /^lib\/[^/]+\/libapp\.so$/] },
  { name: "React Native", screen: /^Lcom\/facebook\/react\//, files: [/^lib\/[^/]+\/lib(?:reactnative|reactnativejni|hermes|hermesvm|jsc)\.so$/, /^assets\/[^/]+\.(?:bundle|jsbundle)$/] },
  { name: "Unity", screen: /^Lcom\/unity3d\/player\//, files: [/^lib\/[^/]+\/libunity\.so$/] },
  { name: ".NET", screen: /^Lcrc64[0-9a-f]{16}\//, files: [/^lib\/[^/]+\/lib(?:monodroid|monosgen-2\.0|assembly-store|assemblies\.[^/]+\.blob)\.so$/] },
  { name: "Godot", screen: /^Lorg\/godotengine\//, files: [/^lib\/[^/]+\/libgodot_android\.so$/] },
  { name: "Python", shared: true, screen: /^Lorg\/kivy\//, files: [/^lib\/[^/]+\/lib(?:main|python[^/]*)\.so$/] },
  { name: "Qt", screen: /^Lorg\/qtproject\//, files: [/^lib\/[^/]+\/libQt[56]Core[^/]*\.so$/i] },
  { name: "Cocos", screen: /^L(?:org\/cocos2dx|com\/cocos)\//, files: [/^lib\/[^/]+\/libcocos[^/]*\.so$/] },
  { name: "machine code", shared: true, screen: /^L(?:android\/app\/NativeActivity;|com\/google\/androidgamesdk\/|org\/libsdl\/)/, files: [/^lib\/[^/]+\/[^/]+\.so$/] },
];

export function kitOf(world) {
  const { vm, manifest, archives } = world, chain = [];
  const name = manifest.launcher?.target || manifest.launcher?.name;
  if (!name) return null;
  const own = `L${name.replaceAll(".", "/")};`;
  let last = own;
  for (let cls = vm.find(own); cls && chain.length < 12; cls = cls.parent) { chain.push(cls.name); last = cls.info.parent ?? last; }
  chain.push(last);
  const blank = [...world.layouts.keys()].every((id) => /^(?:abc|select_dialog|support|mtrl|design)_/.test(world.table?.nameOf(id >>> 0)?.name ?? "")) && !world.drew && !world.pages?.length;
  const names = archives.flatMap((archive) => archive.names());
  return KITS.find((kit) => (chain.some((type) => kit.screen.test(type)) || blank && !kit.shared) && kit.files.every((file) => names.some((path) => file.test(path)))) ?? null;
}
