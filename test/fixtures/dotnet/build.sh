cd "$(dirname "$0")"
csc=/c/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe
export MSYS2_ARG_CONV_EXCL='*'
for name in language patterns crypto remote steal page gap words endless wide text deep calls members identity; do "$csc" /nologo /optimize "/out:$name.bin" "$name.cs"; done
"$csc" /nologo /optimize /target:library /out:plugin-host.dll plugin-host.cs
"$csc" /nologo /optimize /target:library /r:plugin-host.dll /out:plugin.bin plugin.cs
"$csc" /nologo /optimize /target:library /out:tool.bin tool.cs
node -e 'const fs = require("fs"), zlib = require("zlib"); fs.writeFileSync("data.tmp", zlib.gzipSync(fs.readFileSync("steal.bin").map((b, i) => b ^ ((i * 7 + 3) & 255))));'
"$csc" /nologo /optimize /resource:data.tmp,data /out:packer.bin packer.cs
"$csc" /nologo /optimize /r:System.Configuration.dll /out:settings.bin settings.cs
"$csc" /nologo /optimize /platform:x64 "/resource:..\\service64.bin,collect" /out:carrier.bin carrier.cs
"$csc" /nologo /optimize /platform:x64 "/resource:..\\library64.bin,answer" /out:carrier-clean.bin carrier.cs
"$csc" /nologo /optimize /r:System.Net.Http.dll /out:single.bin single.cs
"$csc" /nologo /optimize /r:System.Numerics.dll /r:System.Xml.dll /out:kinds.bin kinds.cs
"$csc" /nologo /optimize /target:library /out:part.dll costura-part.cs
node -e 'const fs = require("fs"); fs.writeFileSync("part.tmp", require("zlib").deflateRawSync(fs.readFileSync("part.dll")));'
"$csc" /nologo /optimize /r:part.dll /resource:part.tmp,costura.part.dll.compressed /out:costura.bin costura.cs
rm -f data.tmp plugin-host.dll part.dll part.tmp
