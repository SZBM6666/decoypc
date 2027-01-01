cd "$(dirname "$0")"
for name in A1 A2 A3 A4 A5 A6 A7 A8 A9 B1 B2 B3 T5; do mkdir -p "out-$name"; javac -nowarn -encoding UTF-8 --release 21 -d "out-$name" "$name.java"; jar --create --file "$name.jar" --main-class "$name" -C "out-$name" .; done
echo "the .txt files hold the lines that real Java 21 prints (English, UTC); lines that depend on the PC are left out"
