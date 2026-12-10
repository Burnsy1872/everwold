#!/usr/bin/env python3
"""Validate the generated Everwold content model against the source package."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from content_lib import load_json, validate_model


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--model",
        default="content/build/content.json",
        help="Generated content model (default: content/build/content.json)",
    )
    parser.add_argument(
        "--source",
        default="content/source",
        help="Read-only source package (default: content/source)",
    )
    args = parser.parse_args()

    model_path = Path(args.model).resolve()
    source = Path(args.source).resolve()

    if not model_path.is_file():
        print(f"Model not found: {model_path}", file=sys.stderr)
        return 2
    if not source.is_dir():
        print(f"Source directory not found: {source}", file=sys.stderr)
        return 2

    model = json.loads(model_path.read_text(encoding="utf-8"))
    chapter_index = load_json(source / "01_STORY" / "chapter_index.json")

    errors, warnings = validate_model(model, source, chapter_index)

    print(f"Model: {model_path}")
    print(f"Scenes: {len(model.get('scenes', []))}")
    print(f"Errors: {len(errors)}")
    for error in errors:
        print(f"  - {error}")
    print(f"Warnings: {len(warnings)}")
    for warning in warnings:
        print(f"  - {warning}")

    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
