"""Build a compact, reproducible tripper atlas catalog from GeoNames CC BY 4.0 dumps.
Usage: python3 scripts/generate-atlas-localities.py cities500.zip admin1CodesASCII.txt
Source: https://download.geonames.org/export/dump/
"""
import gzip
import json
import sys
from itertools import groupby
from pathlib import Path
from zipfile import ZipFile

regions = {}
for line in Path(sys.argv[2]).read_text(encoding="utf-8").splitlines():
    code, name, *_ = line.split("\t")
    regions[code] = name
rows = []
with ZipFile(sys.argv[1]) as archive:
    for line in archive.read("cities500.txt").decode("utf-8").splitlines():
        fields = line.split("\t")
        ident, name, ascii_name, aliases, lat, lng, _, _, country, _, region = fields[:11]
        if not country or not name:
            continue
        # Native and alternate Latin-script names allow both local names and familiar exonyms.
        search_aliases = sorted(set(a for a in aliases.split(",") + [ascii_name] if a and a != name and a.isascii() and 1 < len(a) <= 60))
        rows.append([int(ident), name, regions.get(f"{country}.{region}", region), country,
                     float(lat), float(lng), int(fields[14] or 0), search_aliases])
rows.sort(key=lambda r: (r[3], -r[6], r[0]))
output = Path("src/lib/geo/data/atlas-localities.dat")
index = {}
with output.open("wb") as target:
    for country, group in groupby(rows, key=lambda row: row[3]):
        data = gzip.compress(json.dumps(list(group), separators=(",", ":"), ensure_ascii=False).encode(), mtime=0)
        index[country] = [target.tell(), len(data)]
        target.write(data)
output.with_suffix(".index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
print(f"{len(rows):,} records in {len(index)} independently compressed country blocks; {output.stat().st_size:,} bytes")
