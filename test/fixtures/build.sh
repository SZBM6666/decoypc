cd "$(dirname "$0")"
headers="$(zig env | sed -n 's/.*lib_dir[^"]*"\([^"]*\)".*/\1/p')/libc/include/any-windows-any"
for target in x86_64:64:i386:x86-64 x86:32:i386; do
  arch=${target%%:*}; rest=${target#*:}; bits=${rest%%:*}; machine=${rest#*:}
  zig dlltool -m "$machine" -d msvcrt.def -l "crt$bits.lib"
  for name in thief unpack parent runpe spy hashes chain tricks clipper loader dropper evades runner counts bigmem copies locks checks fills clears windows shares lists signed converts helper controls pictures taskbar letters pool ports maths glance search; do
    zig cc -target "$arch-windows-gnu" -Oz -s -fno-sanitize=all -fno-stack-protector -mno-stack-arg-probe -DSMALL -isystem "$headers" "$name.c" -o "$name$bits.bin" -nostdlib -Wl,-e,start "crt$bits.lib" -lkernel32 -luser32 -lws2_32 -lwinhttp -ladvapi32 -lcrypt32 -lshell32 -lgdi32 -lole32
  done
  entry=DllMain; [ "$bits" = 32 ] && entry=DllMain@12
  zig cc -shared -target "$arch-windows-gnu" -Oz -s -fno-sanitize=all -fno-stack-protector -mno-stack-arg-probe -DSMALL -isystem "$headers" service.c service.def -o "service$bits.bin" -nostdlib -Wl,-e,"$entry" "crt$bits.lib" -lkernel32 -luser32 -lws2_32
  rm "crt$bits.lib"
done
rm loader32.bin
zig cc -target x86_64-windows-gnu -Oz -s -fno-sanitize=all plain.c -o plain64.bin -Wl,--gc-sections
zig cc -shared -target x86_64-windows-gnu -Oz -s -fno-sanitize=all library.c -o library64.bin
rm -f library64.lib library.lib service64.lib service32.lib service.lib
