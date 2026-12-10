#!/usr/bin/env python3
"""Build the Everwold content model from the read-only source package."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from content_lib import (
    SOURCE_PACKAGE,
    SOURCE_ZIP_SHA256,
    build_model,
    render_report,
    source_manifest,
    validate_model,
    write_json,
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        default="content/source",
        help="Read-only source package (default: content/source)",
    )
    parser.add_argument(
        "--out",
        default="content/build",
        help="Output directory (default: content/build)",
    )
    args = parser.parse_args()

    source = Path(args.source).resolve()
    out = Path(args.out).resolve()

    if not source.is_dir():
        print(f"Source directory not found: {source}", file=sys.stderr)
        return 2

    print(f"Reading source: {source}")
    model, report_data = build_model(source)

    print("Validating model...")
    errors, warnings = validate_model(model, source, report_data["chapter_index"])

    out.mkdir(parents=True, exist_ok=True)
    write_json(out / "content.json", model)
    write_json(
        out / "source_manifest.json",
        {
            "package": SOURCE_PACKAGE,
            "zipSha256": SOURCE_ZIP_SHA256,
            "files": source_manifest(source),
        },
    )
    (out / "REPORT.md").write_text(
        render_report(model, report_data, errors, warnings),
        encoding="utf-8",
    )

    print()
    print("Counts:")
    for key, value in model["counts"].items():
        print(f"  {key}: {value}")
    print()
    print(f"Errors: {len(errors)}")
    for error in errors:
        print(f"  - {error}")
    print(f"Warnings: {len(warnings)}")
    for warning in warnings:
        print(f"  - {warning}")
    print()
    print(f"Wrote {out / 'content.json'}")
    print(f"Wrote {out / 'source_manifest.json'}")
    print(f"Wrote {out / 'REPORT.md'}")

    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
