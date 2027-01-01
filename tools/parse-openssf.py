import json
import sys
import tarfile

if len(sys.argv) != 3:
    sys.exit("Usage: python tools/parse-openssf.py <ossf/malicious-packages tar.gz> <output.jsonl>")

with tarfile.open(sys.argv[1], "r|gz") as archive, open(sys.argv[2], "w", encoding="utf-8") as out:
    for member in archive:
        if not member.isfile() or not member.name.endswith(".json") or "/osv/" not in member.name:
            continue
        try:
            entry = json.load(archive.extractfile(member))
        except ValueError:
            continue
        if entry.get("withdrawn") or member.name.split("/")[2] == "withdrawn":
            continue
        for affected in entry.get("affected", []):
            package = affected.get("package")
            if not package:
                continue
            whole = any(
                any(event.get("introduced") == "0" for event in span["events"])
                and not any(end in event for event in span["events"] for end in ("fixed", "last_affected", "limit"))
                for span in affected.get("ranges") or []
            )
            out.write(json.dumps({"eco": package["ecosystem"], "name": package["name"], "all": whole, "v": affected.get("versions") or []}) + "\n")
