#!/usr/bin/env python3
"""Package public/ as a ZIP for Cloudflare Pages direct upload."""

from __future__ import annotations

import argparse
import zipfile
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", default="public")
    parser.add_argument("--out", default="dist/everwold-site.zip")
    args = parser.parse_args()

    public = Path(args.public).resolve()
    out = Path(args.out).resolve()

    if not (public / "index.html").is_file():
        raise SystemExit(f"Missing {public / 'index.html'}")
    if not (public / "data" / "content.json").is_file():
        raise SystemExit("Missing public/data/content.json; run build + sync first.")

    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        out.unlink()

    count = 0
    total = 0
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(public.rglob("*")):
            if not path.is_file():
                continue
            arcname = path.relative_to(public).as_posix()
            archive.write(path, arcname)
            count += 1
            total += path.stat().st_size

    print(f"Wrote {out}")
    print(f"Files: {count}")
    print(f"Uncompressed: {total / 1024 / 1024:.1f} MB")
    print(f"ZIP: {out.stat().st_size / 1024 / 1024:.1f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
