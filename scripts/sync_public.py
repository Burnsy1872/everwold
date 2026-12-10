#!/usr/bin/env python3
"""Copy the generated content model and app-facing art into public/."""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

ART_DIRS = [
    "chapters",
    "collectables",
    "achievements",
    "completion_medal",
    "world_map",
]
ALLOWED_SUFFIXES = {".webp", ".png", ".svg"}
WORLD_MAP_FILES = {
    "Everwold_Illustrated_Map_Polished.webp",
    "Everwold_World_Map.png",
}


def copy_tree(source: Path, destination: Path) -> tuple[int, int]:
    count = 0
    total = 0
    if not source.is_dir():
        return count, total
    destination.mkdir(parents=True, exist_ok=True)
    for path in sorted(source.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in ALLOWED_SUFFIXES:
            continue
        relative = path.relative_to(source)
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
        count += 1
        total += target.stat().st_size
    return count, total


def copy_selected(source: Path, destination: Path, names: set[str]) -> tuple[int, int]:
    count = 0
    total = 0
    if not source.is_dir():
        return count, total
    destination.mkdir(parents=True, exist_ok=True)
    for path in sorted(source.iterdir()):
        if not path.is_file() or path.name not in names:
            continue
        target = destination / path.name
        shutil.copy2(path, target)
        count += 1
        total += target.stat().st_size
    return count, total


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", default="content/source")
    parser.add_argument("--build", default="content/build")
    parser.add_argument("--public", default="public")
    args = parser.parse_args()

    source = Path(args.source).resolve()
    build = Path(args.build).resolve()
    public = Path(args.public).resolve()

    content_json = build / "content.json"
    if not content_json.is_file():
        raise SystemExit(f"Missing {content_json}; run scripts/build_content.py first.")

    data_dir = public / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(content_json, data_dir / "content.json")
    print(f"copied {data_dir / 'content.json'}")

    artwork = source / "05_ARTWORK"
    for name in ART_DIRS:
        if name == "world_map":
            count, total = copy_selected(
                artwork / name,
                public / "assets" / name,
                WORLD_MAP_FILES,
            )
        else:
            count, total = copy_tree(artwork / name, public / "assets" / name)
        print(f"{name}: {count} files, {total / 1024 / 1024:.1f} MB")

    print("done")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
