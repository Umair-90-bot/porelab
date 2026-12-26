"""Package the Vite build and compare every ZIP entry with its source."""
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
dist = root / "dist"
files = {p.relative_to(dist).as_posix(): p for p in dist.rglob("*") if p.is_file()}
required = {"index.html", "models/male.glb", "models/female.glb", "porelab.svg"}
if required - files.keys():
    raise SystemExit(f"Missing files: {required - files.keys()}")
html = files["index.html"].read_text(encoding="utf8")
if not html.split("<head>", 1)[1].lstrip().startswith('<script src="https://www.youtube.com/game_api/v1"></script>'):
    raise SystemExit("SDK must load first")
sizes = [p.stat().st_size for p in files.values()]
if max(sizes) >= 30 * 1024**2 or sum(sizes) >= 250 * 1024**2:
    raise SystemExit("Bundle size exceeded")
folder = root / "release"
folder.mkdir(exist_ok=True)
package = folder / f"PoreLab-{datetime.now():%Y%m%d-%H%M%S}.zip"
with ZipFile(package, "x", ZIP_DEFLATED, compresslevel=9) as archive:
    for name, path in sorted(files.items()):
        archive.write(path, name)
with ZipFile(package) as archive:
    for name, path in files.items():
        if archive.read(name) != path.read_bytes():
            raise SystemExit(f"Mismatch in {name}")
print(package, package.stat().st_size, "bytes")
print(len(files), "files verified,", sum(sizes), "uncompressed bytes")
