cd "$(dirname "$0")"
name=$1 bits=${2:-64} resources=
export MSYS_NO_PATHCONV=1
[ -f "$name.rc" ] && rc /nologo /fo "$name.res" "$name.rc" && resources="$name.res"
cl /nologo /MD /O2 /EHsc /std:c++17 /D_CRT_SECURE_NO_WARNINGS /D_SILENCE_ALL_CXX17_DEPRECATION_WARNINGS "$name.cpp" $resources "/Fe$name$bits.bin" /link winhttp.lib ws2_32.lib
rm -f "$name.obj" "$name.res"
