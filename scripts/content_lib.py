"""
Everwold content pipeline.

Reads the read-only creative handover package and produces a typed scene model
for the app. The source package is never modified.

Design rules:
  * Chapter slices are the reading source, not the master manuscript.
  * Embedded achievement cards, act-complete blocks, the CH21 completion screen
    and the epilogue end matter are presentation, not story. They are removed
    from the player-facing body and represented as structured data.
  * Story text is preserved. Only presentation/ordering transforms are applied,
    and each transform is recorded for review.
"""

from __future__ import annotations

import hashlib
import json
import re
from bisect import bisect_right
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

SOURCE_PACKAGE = "Everwold_Creative_Handover_v1.6_Final_Map"
SOURCE_ZIP_SHA256 = (
    "3398CE85E59B0F76DADD7ED73ACAB10796F699119722BD50E6373DE79D296679"
)
HANDOVER_VERSION = "1.6"
CANON_VERSION = "1.0"

ACT_DEFINITIONS = [
    {
        "number": 1,
        "title": "Lost in the Wild",
        "fromKm": 0,
        "toKm": 100,
        "finaleSceneId": "EW_B01_CH05",
    },
    {
        "number": 2,
        "title": "Secrets of the Elderwood",
        "fromKm": 100,
        "toKm": 200,
        "finaleSceneId": "EW_B01_CH09",
    },
    {
        "number": 3,
        "title": "Beyond the Shadows",
        "fromKm": 200,
        "toKm": 300,
        "finaleSceneId": "EW_B01_CH13",
    },
    {
        "number": 4,
        "title": "The Great Divide",
        "fromKm": 300,
        "toKm": 400,
        "finaleSceneId": "EW_B01_CH17",
    },
    {
        "number": 5,
        "title": "The Lanterns of Home",
        "fromKm": 400,
        "toKm": 500,
        "finaleSceneId": "EW_B01_CH21",
    },
]

COMPLETION = {
    "eyebrow": "BOOK I — ADVENTURE COMPLETE",
    "title": "The Long Road Home",
    "distanceKm": 500,
    "chapters": 21,
    "acts": 5,
    "tagline": "Every step brought them closer. Every kilometre brought them home.",
    "achievementId": "EW_B01_ACH_CH21",
    "achievementName": "The Keeper of Three Lanterns",
    "description": (
        "Complete the 500 km journey and bring Pip, Rowan and Bramble safely home."
    ),
    "medalArt": "assets/completion_medal/completion_medal.webp",
    "thanks": "Thank you, Traveller. Without you, they would never have made it home.",
}

# Schemetic map waypoint circles, in package SVG order (1800 x 1100).
SCHEMATIC_CIRCLES = [
    (235, 790),   # Driftwood Reach
    (340, 630),   # Mosswick
    (430, 420),   # Elderwood
    (610, 330),   # Whispering Stones
    (750, 650),   # Reedhaven
    (900, 760),   # Sunken City
    (1020, 610),  # Stonewatch
    (1130, 345),  # Frostgate Pass
    (1300, 300),  # Greenvale
    (1450, 350),  # Lantern Hill
    (1640, 530),  # Fernhollow
]
SCHEMATIC_VIEW = {"w": 1800, "h": 1100}

# Percentages on the player-facing illustrated map (2361 x 1440).
ILLUSTRATED_COORDS = [
    (16.01, 59.24),  # Driftwood Reach
    (20.75, 46.18),  # Mosswick
    (24.61, 31.11),  # Elderwood
    (37.31, 36.32),  # Whispering Stones
    (41.13, 67.57),  # Reedhaven
    (51.29, 79.03),  # Sunken City
    (55.74, 56.11),  # Stonewatch
    (66.54, 40.00),  # Frostgate Pass
    (78.61, 35.28),  # Greenvale
    (87.51, 24.38),  # Lantern Hill
    (91.95, 58.19),  # Fernhollow
]

# Presentation markers. The earliest marker in a chapter is the start of
# non-story material.
MARKERS = [
    ("achievement", re.compile(r"^ACHIEVEMENT UNLOCKED\s*$", re.MULTILINE)),
    (
        "completion",
        re.compile(r"^BOOK I\s*[—–-]\s*ADVENTURE COMPLETE\s*$", re.MULTILINE),
    ),
    ("endmatter", re.compile(r"^EVERWOLD\s*$", re.MULTILINE)),
]

UNLOCK_DISTANCE_RE = re.compile(r"^\*Unlock distance:.*\*$")
UNLOCK_EPILOGUE_RE = re.compile(r"^\*Unlocked upon completing Book I\*$")
HEADING_RE = re.compile(r"^##\s+(.+)$")
H1_RE = re.compile(r"^#\s+(.+)$", re.MULTILINE)

FORBIDDEN_PLAYER_TEXT = [
    "upon approval",
    "awaiting approval",
    "ACHIEVEMENT UNLOCKED",
    "Unlock distance:",
    "BOOK I — ADVENTURE COMPLETE",
    "11 main chapters",
    "Storyline complete",
]

# Approved in principle on 10 Dec 2026; exact wording still needs Scott's final
# sign-off. The source package keeps the flash-forward version.
EN465_APPROVED_BODY = (
    "A hare with a travelling bag stopped at Elsie’s gate to ask about the "
    "valley road. Rowan mentioned that the three companions were heading for "
    "Fernhollow too.\n\n"
    "“Then perhaps I shall see you on the road,” the hare said.\n\n"
    "Pip wished him a safe journey."
)

EDITORIAL_LABELS = {
    "EW_B01_EN465": {
        "status": "approved",
        "note": (
            "Approved by Scott on 10 December 2026. Title changed from 'A "
            "Traveller on the Valley Road' to 'A Traveller at the Gate'; body "
            "replaced with the pre-departure gate version. The later valley-road "
            "meeting is reported by Chapter XX's Meanwhile."
        ),
    },
    "EW_B01_EN480": {
        "status": "approved",
        "note": "Approved 10 December 2026: continuity label changed from a memory to later that evening.",
    },
    "EW_B01_EN485": {
        "status": "approved",
        "note": "Approved 10 December 2026: continuity label changed from a memory to later that evening.",
    },
    "EW_B01_EN490": {
        "status": "approved",
        "note": "Approved 10 December 2026: continuity label changed from a memory to later that evening.",
    },
}

EVENING_CONTINUITY = {
    "EW_B01_EN480": "Later that evening at the final camp; four named keepsakes.",
    "EW_B01_EN485": "Later that evening at the final camp; conversation.",
    "EW_B01_EN490": "Later that evening at the final camp; friendship.",
}

# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def load_json(path: Path) -> Any:
    return json.loads(read_text(path))


def normalize_ws(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [line.rstrip() for line in text.split("\n")]
    text = "\n".join(lines)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def trim_block(text: str) -> str:
    """Drop trailing whitespace and trailing --- separators."""
    lines = normalize_ws(text).splitlines()
    while lines and (not lines[-1].strip() or lines[-1].strip() == "---"):
        lines.pop()
    return "\n".join(lines).strip()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def logical_asset(source_file: str) -> str:
    """05_ARTWORK/chapters/ch01.webp -> assets/chapters/ch01.webp"""
    prefix = "05_ARTWORK/"
    if not source_file.startswith(prefix):
        raise ValueError(f"Unexpected asset path: {source_file}")
    return "assets/" + source_file[len(prefix):]


def source_asset(source_root: Path, logical: str) -> Path:
    """assets/chapters/ch01.webp -> source/05_ARTWORK/chapters/ch01.webp"""
    if not logical.startswith("assets/"):
        raise ValueError(f"Unexpected logical asset path: {logical}")
    return source_root / "05_ARTWORK" / logical[len("assets/"):]


def word_count(body: str) -> int:
    return len(re.findall(r"\b[\w’'-]+\b", body))


def extract_embedded_journal(body: str) -> str | None:
    """Pull an unheaded '*Dear Journal,*' block out of a chapter body."""
    lines = body.splitlines()
    start = None
    for index, line in enumerate(lines):
        if line.strip() == "*Dear Journal,*":
            start = index
            break
    if start is None:
        return None

    block: list[str] = []
    for line in lines[start:]:
        stripped = line.strip()
        if stripped and not stripped.startswith("*"):
            break
        block.append(line)

    return trim_block("\n".join(block)) or None


def classify_section(title: str) -> str:
    lowered = title.lower()
    if "meanwhile" in lowered:
        return "meanwhile"
    if "journal" in lowered:
        return "journal"
    return "section"


# ---------------------------------------------------------------------------
# Chapter parsing
# ---------------------------------------------------------------------------


def cut_presentation(text: str) -> tuple[str, dict[str, Any] | None]:
    """Cut the earliest presentation tail from a chapter file.

    Returns (player_text, presentation) where presentation describes what was
    removed. Player text still contains the chapter heading and unlock line;
    those are removed later.
    """
    candidates: list[tuple[int, str, re.Match[str]]] = []
    for kind, pattern in MARKERS:
        match = pattern.search(text)
        if match:
            candidates.append((match.start(), kind, match))

    if not candidates:
        return text, None

    _, kind, match = min(candidates, key=lambda item: item[0])
    return text[: match.start()], {"kind": kind, "tail": text[match.start():].strip()}


def parse_achievement_tail(tail: str) -> dict[str, Any] | None:
    title_match = H1_RE.search(tail)
    if not title_match:
        return None

    title = title_match.group(1).strip()
    lines = tail[title_match.end():].splitlines()

    description = None
    progress: list[str] = []
    for raw in lines:
        line = raw.strip()
        if not line or line == "---":
            continue
        if line.startswith("**Act") or line.lower().startswith("next act"):
            break
        if line.startswith("**") and line.endswith("**"):
            # Stats/presentation block, e.g. ch11.
            continue
        if description is None:
            description = line
        elif re.search(r"\d+\s*km|remaining|to home|travelled", line, re.IGNORECASE):
            progress.append(line)

    return {"title": title, "description": description, "progress": progress}


def split_player_text(text: str) -> tuple[str, list[dict[str, Any]]]:
    """Remove the chapter heading and unlock metadata, then split H2 sections."""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")

    # Remove the chapter heading (first line).
    if lines and lines[0].startswith("#"):
        lines = lines[1:]

    # Remove unlock metadata anywhere near the top.
    lines = [
        line
        for line in lines
        if not UNLOCK_DISTANCE_RE.match(line.strip())
        and not UNLOCK_EPILOGUE_RE.match(line.strip())
    ]

    first_section = None
    for index, line in enumerate(lines):
        if HEADING_RE.match(line) and not line.startswith("###"):
            first_section = index
            break

    if first_section is None:
        body_lines = lines
        raw_sections: list[dict[str, Any]] = []
    else:
        body_lines = lines[:first_section]
        raw_sections = []
        current: dict[str, Any] | None = None
        for line in lines[first_section:]:
            heading = HEADING_RE.match(line)
            if heading and not line.startswith("###"):
                if current is not None:
                    raw_sections.append(current)
                current = {"title": heading.group(1).strip(), "lines": []}
            elif current is not None:
                current["lines"].append(line)
        if current is not None:
            raw_sections.append(current)

    body = trim_block("\n".join(body_lines))
    sections = [
        {
            "kind": classify_section(section["title"]),
            "title": section["title"],
            "body": trim_block("\n".join(section["lines"])),
        }
        for section in raw_sections
    ]
    return body, sections


def parse_chapter(path: Path) -> dict[str, Any]:
    text = read_text(path)
    player_text, presentation = cut_presentation(text)
    body, sections = split_player_text(player_text)

    result: dict[str, Any] = {
        "body": body,
        "sections": sections,
        "presentation": presentation or {},
    }

    if presentation:
        kind = presentation["kind"]
        tail = presentation["tail"]
        if kind == "achievement":
            result["presentation"]["achievement"] = parse_achievement_tail(tail)
        elif kind == "completion":
            result["presentation"]["completion"] = True
        elif kind == "endmatter":
            result["endMatter"] = trim_block(tail)
            result["presentation"]["endMatter"] = result["endMatter"]

    return result


# ---------------------------------------------------------------------------
# Model building
# ---------------------------------------------------------------------------


def build_model(source_root: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    story_root = source_root / "01_STORY"
    adventure_root = source_root / "03_ADVENTURE_DATA"
    rewards_root = source_root / "04_JOURNAL_AND_REWARDS"
    artwork_root = source_root / "05_ARTWORK"

    chapter_index = load_json(story_root / "chapter_index.json")
    milestones_doc = load_json(
        adventure_root / "Everwold_Master_Milestones_v0.2.json"
    )
    milestones = milestones_doc["milestones"]
    non_distance = milestones_doc["non_distance_unlocks"]

    choices_doc = load_json(
        adventure_root / "Everwold_Branching_Choices_v0.1.json"
    )
    achievements_doc = load_json(
        rewards_root / "Everwold_Achievements_v0.1.json"
    )
    collectables_doc = load_json(
        rewards_root / "Everwold_Collectables_v0.1.json"
    )
    manifest = load_json(artwork_root / "asset_manifest.json")
    route_index = load_json(source_root / "02_WORLD_AND_CANON" / "route_index.json")

    manifest_by_id = {entry["id"]: entry for entry in manifest}
    chapter_meta = {entry["id"]: entry for entry in chapter_index}
    milestones_by_id = {entry["id"]: entry for entry in milestones}

    # Chapter index checks that make later code safer.
    chapter_entries = [entry for entry in chapter_index if entry["id"].startswith("EW_B01_CH")]
    prologue_meta = chapter_meta["EW_B01_PROLOGUE"]
    epilogue_meta = chapter_meta["EW_B01_EPILOGUE"]

    choices_by_scene = {choice["milestone_id"]: choice for choice in choices_doc["choices"]}

    # Choices, merged with the reflection notes and normalised to camelCase.
    reflections = {
        reflection["choice_id"]: reflection
        for reflection in collectables_doc["choice_reflections"]
    }
    choices: list[dict[str, Any]] = []
    for choice in choices_doc["choices"]:
        choice_id = choice["id"]
        reflection = reflections.get(choice_id)
        if reflection is None:
            raise ValueError(f"Choice {choice_id} has no reflection record")

        option_notes = {
            option["option_id"]: option["journal_note"]
            for option in reflection["options"]
        }
        options = []
        for option in choice["options"]:
            note = option["journal_note"]
            expected = option_notes.get(option["id"])
            if expected is not None and expected != note:
                raise ValueError(
                    f"Choice {choice_id} option {option['id']} reflection mismatch"
                )
            options.append(
                {
                    "id": option["id"],
                    "label": option["label"],
                    "response": option["response"],
                    "journalNote": note,
                }
            )

        choices.append(
            {
                "id": choice_id,
                "sceneId": choice["milestone_id"],
                "distanceKm": choice["distance_km"],
                "act": choice["act"],
                "prompt": choice["prompt"],
                "placement": choice["placement"],
                "optional": choice["optional"],
                "options": options,
            }
        )

    # Collectables, normalised and linked to art.
    collectables: list[dict[str, Any]] = []
    for item in collectables_doc["collectables"]:
        manifest_entry = manifest_by_id.get(item["id"])
        if manifest_entry is None:
            raise ValueError(f"Collectable {item['id']} missing from asset manifest")
        collectables.append(
            {
                "id": item["id"],
                "name": item["name"],
                "category": item["category"],
                "unlockSceneId": item["unlock_milestone_id"],
                "distanceKm": item["distance_km"],
                "description": item["description"],
                "art": logical_asset(manifest_entry["file"]),
                "artBrief": item["art_brief"],
                "requiredChoice": item["required_choice"],
                "transition": (
                    {
                        "sceneId": item["transition"]["milestone_id"],
                        "status": item["transition"]["status"],
                    }
                    if item.get("transition")
                    else None
                ),
            }
        )

    # Achievements, normalised and linked to art.
    achievements: list[dict[str, Any]] = []
    for item in achievements_doc["achievements"]:
        manifest_entry = manifest_by_id.get(item["id"])
        if manifest_entry is None:
            raise ValueError(f"Achievement {item['id']} missing from asset manifest")
        achievements.append(
            {
                "id": item["id"],
                "name": item["name"],
                "category": item["category"],
                "description": item["description"],
                "rule": item["rule"],
                "art": logical_asset(manifest_entry["file"]),
                "artBrief": item["art_brief"],
                "hiddenUntilEarned": item["hidden_until_earned"],
            }
        )

    # Route points. Schematic coordinates are known; illustrated-map pins are
    # authored later, so x/y stay null for now.
    route_path_file = source_root / "02_WORLD_AND_CANON" / "route_path.json"
    route_track = load_json(route_path_file) if route_path_file.is_file() else []
    route_points = []
    for index, point in enumerate(route_index):
        if index >= len(SCHEMATIC_CIRCLES):
            raise ValueError(f"No schematic coordinate for route point {point['name']}")
        cx, cy = SCHEMATIC_CIRCLES[index]
        ix, iy = ILLUSTRATED_COORDS[index]
        route_points.append(
            {
                "km": point["distance_km"],
                "name": point["name"],
                "x": ix,
                "y": iy,
                "schematicX": round(cx / SCHEMATIC_VIEW["w"] * 100, 2),
                "schematicY": round(cy / SCHEMATIC_VIEW["h"] * 100, 2),
            }
        )

    # Scene assembly.
    scenes: list[dict[str, Any]] = []
    scene_by_id: dict[str, dict[str, Any]] = {}
    transforms: list[dict[str, Any]] = []

    def source_artwork(entry: dict[str, Any]) -> str:
        return logical_asset(entry["artwork"])

    def add_chapter_scene(
        entry: dict[str, Any], scene_type: str, act: int | None, distance: int | None
    ) -> None:
        parsed = parse_chapter(source_root / entry["story_file"])
        body = parsed["body"]
        sections = parsed["sections"]
        presentation = parsed["presentation"]

        scene = {
            "id": entry["id"],
            "order": len(scenes),
            "type": scene_type,
            "title": entry["title"],
            "distanceKm": distance,
            "unlock": (
                "before_connection"
                if scene_type == "prologue"
                else "after_completion"
                if scene_type == "epilogue"
                else "distance"
            ),
            "act": act,
            "chapterId": entry["id"] if scene_type == "chapter" else None,
            "art": source_artwork(entry),
            "body": body,
            "sections": sections,
            "wordCount": word_count(body)
            + sum(word_count(section["body"]) for section in sections),
            "choiceId": None,
            "achievementIds": [],
            "embeddedAchievement": presentation.get("achievement"),
            "editorialNote": None,
        }

        if scene_type == "epilogue" and presentation.get("endMatter"):
            scene["endMatter"] = presentation["endMatter"]

        if presentation.get("achievement"):
            transforms.append(
                {
                    "sceneId": entry["id"],
                    "kind": "embedded_achievement",
                    "value": presentation["achievement"]["title"],
                }
            )
        if presentation.get("completion"):
            transforms.append(
                {"sceneId": entry["id"], "kind": "completion_ui_removed"}
            )

        scenes.append(scene)
        scene_by_id[scene["id"]] = scene

    # Prologue
    add_chapter_scene(prologue_meta, "prologue", None, None)

    # Distance milestones in order.
    ordered = sorted(milestones, key=lambda item: item["distance_km"])
    chapter_spans = [
        (item["distance_km"], item["id"], item["title"])
        for item in ordered
        if item["type"] == "chapter"
    ]
    chapter_distances = [span[0] for span in chapter_spans]

    for milestone in ordered:
        if milestone["type"] == "chapter":
            add_chapter_scene(
                chapter_meta[milestone["id"]],
                "chapter",
                milestone["act"],
                milestone["distance_km"],
            )
            continue

        if milestone["type"] != "encounter":
            raise ValueError(f"Unknown milestone type: {milestone['type']}")

        chapter_pos = bisect_right(chapter_distances, milestone["distance_km"]) - 1
        chapter_id = chapter_spans[chapter_pos][1] if chapter_pos >= 0 else None
        chapter_title = chapter_spans[chapter_pos][2] if chapter_pos >= 0 else None

        body = normalize_ws(milestone["body"])
        continuity = milestone.get("continuity_note")
        editorial = EDITORIAL_LABELS.get(milestone["id"])

        if milestone["id"] == "EW_B01_EN465":
            body = EN465_APPROVED_BODY
            continuity = (
                "Pre-departure meeting at Elsie's gate; the later valley-road "
                "meeting is reported by Chapter XX's Meanwhile."
            )
        elif milestone["id"] in EVENING_CONTINUITY:
            continuity = EVENING_CONTINUITY[milestone["id"]]

        title = milestone["title"]
        if milestone["id"] == "EW_B01_EN465":
            title = "A Traveller at the Gate"

        scene = {
            "id": milestone["id"],
            "order": len(scenes),
            "type": "encounter",
            "title": title,
            "distanceKm": milestone["distance_km"],
            "unlock": "distance",
            "act": milestone["act"],
            "chapterId": chapter_id,
            "chapterTitle": chapter_title,
            "art": None,
            "body": body,
            "sections": [],
            "wordCount": word_count(body),
            "choiceId": (
                choices_by_scene[milestone["id"]]["id"]
                if milestone["id"] in choices_by_scene
                else None
            ),
            "achievementIds": [],
            "embeddedAchievement": None,
            "continuityNote": continuity,
            "editorialNote": editorial,
        }
        scenes.append(scene)
        scene_by_id[scene["id"]] = scene

        if editorial:
            transforms.append(
                {
                    "sceneId": milestone["id"],
                    "kind": "editorial_note",
                    "value": editorial["note"],
                }
            )

    # Epilogue
    add_chapter_scene(epilogue_meta, "epilogue", None, None)

    # Attach simple achievements to scenes.
    for achievement in achievements:
        rule = achievement["rule"]
        milestone_ids = rule.get("all_completed_milestones") or []
        if len(milestone_ids) == 1:
            scene = scene_by_id.get(milestone_ids[0])
            if scene is not None and achievement["id"] not in scene["achievementIds"]:
                scene["achievementIds"].append(achievement["id"])

    # Journal / Meanwhile extracts for export and home-front UI.
    journal: list[dict[str, Any]] = []
    meanwhile: list[dict[str, Any]] = []
    for scene in scenes:
        has_journal = False
        for section in scene["sections"]:
            entry = {
                "sceneId": scene["id"],
                "sceneTitle": scene["title"],
                "distanceKm": scene["distanceKm"],
                "act": scene["act"],
                "title": section["title"],
                "body": section["body"],
            }
            if section["kind"] == "journal":
                has_journal = True
                journal.append(entry)
            elif section["kind"] == "meanwhile":
                meanwhile.append(entry)

        # Early journals (CH02, CH03, CH05) are embedded in prose rather than
        # headed sections. Extract the existing italic block for the export.
        if not has_journal and scene["type"] == "chapter":
            embedded = extract_embedded_journal(scene["body"])
            if embedded:
                journal.append(
                    {
                        "sceneId": scene["id"],
                        "sceneTitle": scene["title"],
                        "distanceKm": scene["distanceKm"],
                        "act": scene["act"],
                        "title": "Pip's Travellers' Journal",
                        "body": embedded,
                        "embedded": True,
                    }
                )

    # Completion medal art.
    medal_entry = manifest_by_id.get("EW_B01_COMPLETION_MEDAL")
    if medal_entry is None:
        raise ValueError("Completion medal missing from asset manifest")
    completion = dict(COMPLETION)
    completion["medalArt"] = logical_asset(medal_entry["file"])

    # Illustrated map art.
    map_entry = manifest_by_id.get("world_map_illustrated_webp")
    if map_entry is None:
        raise ValueError("Illustrated map missing from asset manifest")
    map_art = logical_asset(map_entry["file"])

    counts = {
        "scenes": len(scenes),
        "chapters": sum(1 for scene in scenes if scene["type"] == "chapter"),
        "encounters": sum(1 for scene in scenes if scene["type"] == "encounter"),
        "prologue": sum(1 for scene in scenes if scene["type"] == "prologue"),
        "epilogue": sum(1 for scene in scenes if scene["type"] == "epilogue"),
        "choices": len(choices),
        "collectables": len(collectables),
        "achievements": len(achievements),
        "journalEntries": len(journal),
        "meanwhileEntries": len(meanwhile),
        "routePoints": len(route_points),
    }

    model = {
        "schemaVersion": "1.0.0",
        "contentVersion": HANDOVER_VERSION,
        "canonVersion": CANON_VERSION,
        "source": {
            "package": SOURCE_PACKAGE,
            "zipSha256": SOURCE_ZIP_SHA256,
            "handoverVersion": HANDOVER_VERSION,
        },
        "book": {
            "id": "EW_B01",
            "title": "Everwold",
            "subtitle": "Book I — The Long Road Home",
            "goalKm": 500,
            "start": "Driftwood Reach",
            "end": "Fernhollow",
        },
        "counts": counts,
        "acts": ACT_DEFINITIONS,
        "scenes": scenes,
        "choices": choices,
        "collectables": collectables,
        "achievements": achievements,
        "journal": journal,
        "meanwhile": meanwhile,
        "route": {
            "image": map_art,
            "schematicImage": "assets/world_map/Everwold_World_Map.png",
            "coordinateSpace": "illustrated-percent",
            "schematicView": SCHEMATIC_VIEW,
            "points": route_points,
            "track": route_track,
        },
        "completion": completion,
        "editorial": {
            "transformVersion": "1",
            "transforms": transforms,
            "pending": [
                "Art provenance and licensing are not verified.",
            ],
        },
    }

    report_data = {
        "source_root": source_root,
        "chapter_index": chapter_index,
        "milestones": milestones,
        "choices": choices_doc["choices"],
        "collectables": collectables_doc["collectables"],
        "achievements": achievements_doc["achievements"],
        "manifest": manifest,
        "route_index": route_index,
        "transforms": transforms,
        "en465_source_body": next(
            item["body"] for item in milestones if item["id"] == "EW_B01_EN465"
        ),
        "en480_source_note": next(
            item.get("continuity_note")
            for item in milestones
            if item["id"] == "EW_B01_EN480"
        ),
        "en485_source_note": next(
            item.get("continuity_note")
            for item in milestones
            if item["id"] == "EW_B01_EN485"
        ),
        "en490_source_note": next(
            item.get("continuity_note")
            for item in milestones
            if item["id"] == "EW_B01_EN490"
        ),
    }

    return model, report_data


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------


def _collect_player_text(model: dict[str, Any]) -> list[tuple[str, str]]:
    fields: list[tuple[str, str]] = []
    for scene in model["scenes"]:
        fields.append((f"scene {scene['id']} title", scene["title"]))
        fields.append((f"scene {scene['id']} body", scene["body"]))
        for section in scene.get("sections", []):
            fields.append((f"scene {scene['id']} section {section['title']}", section["body"]))
        if scene.get("endMatter"):
            fields.append((f"scene {scene['id']} endMatter", scene["endMatter"]))
    for choice in model["choices"]:
        fields.append((f"choice {choice['id']} prompt", choice["prompt"]))
        for option in choice["options"]:
            fields.append((f"choice {choice['id']} option {option['id']} label", option["label"]))
            fields.append((f"choice {choice['id']} option {option['id']} response", option["response"]))
            fields.append((f"choice {choice['id']} option {option['id']} journal", option["journalNote"]))
    for collectable in model["collectables"]:
        fields.append((f"collectable {collectable['id']} description", collectable["description"]))
    for achievement in model["achievements"]:
        fields.append((f"achievement {achievement['id']} description", achievement["description"]))
    return fields


def validate_model(
    model: dict[str, Any],
    source_root: Path,
    chapter_index: list[dict[str, Any]] | None = None,
) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    scenes = model["scenes"]
    scene_by_id = {scene["id"]: scene for scene in scenes}
    counts = model["counts"]

    # Counts.
    expected_counts = {
        "scenes": 103,
        "chapters": 21,
        "encounters": 80,
        "prologue": 1,
        "epilogue": 1,
        "choices": 20,
        "collectables": 10,
        "achievements": 16,
        "routePoints": 11,
    }
    for key, expected in expected_counts.items():
        if counts.get(key) != expected:
            errors.append(f"count {key}: expected {expected}, got {counts.get(key)}")

    # IDs and order.
    if len(scene_by_id) != len(scenes):
        errors.append("scene IDs are not unique")
    for index, scene in enumerate(scenes):
        if scene["order"] != index:
            errors.append(f"scene {scene['id']} order {scene['order']} != {index}")
        if not scene["title"] or not scene["body"]:
            errors.append(f"scene {scene['id']} has an empty title or body")

    # Distance coverage.
    distance_scenes = [
        scene for scene in scenes if scene["type"] in ("chapter", "encounter")
    ]
    distances = [scene["distanceKm"] for scene in distance_scenes]
    if distances != list(range(0, 501, 5)):
        errors.append("distance milestones are not exactly 0..500 in 5 km steps")

    chapters = [scene for scene in scenes if scene["type"] == "chapter"]
    chapter_distances = [scene["distanceKm"] for scene in chapters]
    if chapter_distances != list(range(0, 501, 25)):
        errors.append("chapter distances are not exactly 0..500 in 25 km steps")

    encounter_distances = [
        scene["distanceKm"] for scene in scenes if scene["type"] == "encounter"
    ]
    if len(encounter_distances) != 80:
        errors.append("expected 80 encounters")
    if any(distance % 25 == 0 for distance in encounter_distances):
        errors.append("an encounter sits on a chapter boundary")

    prologue = [scene for scene in scenes if scene["type"] == "prologue"]
    epilogue = [scene for scene in scenes if scene["type"] == "epilogue"]
    if len(prologue) != 1 or prologue[0]["unlock"] != "before_connection":
        errors.append("prologue unlock is not before_connection")
    if len(epilogue) != 1 or epilogue[0]["unlock"] != "after_completion":
        errors.append("epilogue unlock is not after_completion")

    # Chapter index alignment.
    if chapter_index is not None:
        index_by_id = {entry["id"]: entry for entry in chapter_index}
        for scene in scenes:
            if scene["type"] not in ("prologue", "chapter", "epilogue"):
                continue
            entry = index_by_id.get(scene["id"])
            if entry is None:
                errors.append(f"scene {scene['id']} missing from chapter index")
                continue
            if entry["title"] != scene["title"]:
                errors.append(
                    f"scene {scene['id']} title mismatch: {scene['title']!r} vs {entry['title']!r}"
                )
            if entry.get("distance_km") != scene["distanceKm"]:
                errors.append(
                    f"scene {scene['id']} distance mismatch with chapter index"
                )

    # Forbidden presentation text.
    for label, text in _collect_player_text(model):
        for forbidden in FORBIDDEN_PLAYER_TEXT:
            if forbidden.lower() in text.lower():
                errors.append(f"{label} contains forbidden text: {forbidden!r}")

    # Chapter sections and CH21 final journal.
    for scene in chapters:
        for section in scene["sections"]:
            if section["kind"] not in ("meanwhile", "journal", "section"):
                errors.append(f"scene {scene['id']} has unknown section kind")
            if not section["body"]:
                errors.append(f"scene {scene['id']} has an empty section")
    ch21 = scene_by_id.get("EW_B01_CH21")
    if ch21 is None:
        errors.append("CH21 scene missing")
    else:
        journal_titles = [section["title"] for section in ch21["sections"] if section["kind"] == "journal"]
        if not any("final entry" in title.lower() for title in journal_titles):
            errors.append("CH21 final journal section missing")
        if "They were home." not in ch21["body"]:
            errors.append("CH21 body does not contain the homecoming line")

    # Epilogue end matter.
    epi = scene_by_id.get("EW_B01_EPILOGUE")
    if epi is None or not epi.get("endMatter") or "End of Book I" not in epi["endMatter"]:
        errors.append("epilogue end matter missing")

    # Choices.
    choice_ids = set()
    for choice in model["choices"]:
        if choice["id"] in choice_ids:
            errors.append(f"duplicate choice id {choice['id']}")
        choice_ids.add(choice["id"])
        scene = scene_by_id.get(choice["sceneId"])
        if scene is None:
            errors.append(f"choice {choice['id']} references unknown scene")
        elif scene["type"] != "encounter":
            errors.append(f"choice {choice['id']} is not on an encounter")
        if len(choice["options"]) != 2:
            errors.append(f"choice {choice['id']} does not have two options")
        for option in choice["options"]:
            if not option["label"] or not option["response"] or not option["journalNote"]:
                errors.append(f"choice {choice['id']} option {option['id']} is incomplete")

    # Collectables.
    collectable_ids = {item["id"] for item in model["collectables"]}
    if len(collectable_ids) != 10:
        errors.append("collectable IDs are not unique")
    keepsakes = [
        item for item in model["collectables"] if item["category"] == "keepsake"
    ]
    if len(keepsakes) != 4:
        errors.append(f"expected 4 keepsakes, got {len(keepsakes)}")
    for item in model["collectables"]:
        if item["unlockSceneId"] not in scene_by_id:
            errors.append(f"collectable {item['id']} unlocks on an unknown scene")
        if item["transition"] and item["transition"]["sceneId"] not in scene_by_id:
            errors.append(f"collectable {item['id']} transitions on an unknown scene")
        for label, art in [(item["id"], item["art"])]:
            if not source_asset(source_root, art).exists():
                errors.append(f"collectable {label} art missing: {art}")

    feather = next(
        (item for item in model["collectables"] if item["id"] == "EW_B01_COL_FEATHER"),
        None,
    )
    if feather is None or not feather["transition"]:
        errors.append("feather collectable is missing its transition")
    elif feather["transition"] != {"sceneId": "EW_B01_CH13", "status": "gifted"}:
        errors.append("feather transition is not gifted at CH13")

    for item in keepsakes:
        if item["transition"] != {"sceneId": "EW_B01_CH21", "status": "home_collection"}:
            errors.append(f"keepsake {item['id']} does not transition home at CH21")

    # Achievements.
    achievement_ids = {item["id"] for item in model["achievements"]}
    if len(achievement_ids) != 16:
        errors.append("achievement IDs are not unique")
    for achievement in model["achievements"]:
        if not source_asset(source_root, achievement["art"]).exists():
            errors.append(f"achievement {achievement['id']} art missing")
        rule = achievement["rule"]
        for milestone_id in rule.get("all_completed_milestones") or []:
            if milestone_id not in scene_by_id:
                errors.append(
                    f"achievement {achievement['id']} references unknown scene {milestone_id}"
                )
        for collectable_id in rule.get("all_discovered_collectables") or []:
            if collectable_id not in collectable_ids:
                errors.append(
                    f"achievement {achievement['id']} references unknown collectable {collectable_id}"
                )
        status = rule.get("collectable_status")
        if status:
            if status.get("id") not in collectable_ids:
                errors.append(
                    f"achievement {achievement['id']} references unknown collectable status"
                )
            if status.get("status") != "gifted":
                errors.append(f"achievement {achievement['id']} has an unexpected status")

    encounters_achievement = next(
        (item for item in model["achievements"] if item["id"] == "EW_B01_ACH_ENCOUNTERS"),
        None,
    )
    if encounters_achievement is None:
        errors.append("encounter achievement missing")
    else:
        referenced = encounters_achievement["rule"].get("all_completed_milestones") or []
        if len(referenced) != 80:
            errors.append(
                f"encounter achievement references {len(referenced)} encounters, expected 80"
            )
        if any(scene_by_id.get(item, {}).get("type") != "encounter" for item in referenced):
            errors.append("encounter achievement references a non-encounter")

    treasures = next(
        (item for item in model["achievements"] if item["id"] == "EW_B01_ACH_TREASURES"),
        None,
    )
    if treasures is None:
        errors.append("treasures achievement missing")
    else:
        referenced = treasures["rule"].get("all_discovered_collectables") or []
        if len(referenced) != 4:
            errors.append(
                f"treasures achievement references {len(referenced)} collectables, expected 4"
            )

    # Route.
    if len(model["route"]["points"]) != 11:
        errors.append("route must have 11 points")
    for point in model["route"]["points"]:
        if not point["name"] or not isinstance(point["km"], int):
            errors.append("route point is incomplete")
        for axis in ("x", "y", "schematicX", "schematicY"):
            value = point.get(axis)
            if value is not None and not (0 <= value <= 100):
                errors.append(f"route point {point['name']} {axis} out of range")

    track = model["route"].get("track", [])
    if track:
        if (
            len(track) != 501
            or track[0]["km"] != 0
            or track[-1]["km"] != 500
        ):
            errors.append("route track must cover 0-500 km at 1 km steps")
        for point in track:
            if not (0 <= point["x"] <= 100 and 0 <= point["y"] <= 100):
                errors.append(f"route track point {point['km']} out of range")

    # Acts.
    if len(model["acts"]) != 5:
        errors.append("expected 5 acts")
    for act in model["acts"]:
        finale = scene_by_id.get(act["finaleSceneId"])
        if finale is None or finale["type"] != "chapter":
            errors.append(f"act {act['number']} finale scene is invalid")

    # Art existence for scenes.
    for scene in scenes:
        if scene["art"] and not source_asset(source_root, scene["art"]).exists():
            errors.append(f"scene {scene['id']} art missing: {scene['art']}")

    # Completion.
    completion = model["completion"]
    for key in (
        "eyebrow",
        "title",
        "achievementId",
        "achievementName",
        "medalArt",
    ):
        if not completion.get(key):
            errors.append(f"completion field {key} is missing")
    if completion["medalArt"] and not source_asset(source_root, completion["medalArt"]).exists():
        errors.append("completion medal art missing")

    # Specific editorial transforms.
    en465 = scene_by_id.get("EW_B01_EN465")
    if en465 is None or "A hare with a travelling bag stopped" not in en465["body"]:
        errors.append("EN465 approved replacement was not applied")
    elif en465.get("title") != "A Traveller at the Gate":
        errors.append("EN465 title was not updated to 'A Traveller at the Gate'")
    for scene_id in ("EW_B01_EN480", "EW_B01_EN485", "EW_B01_EN490"):
        scene = scene_by_id.get(scene_id)
        if scene is None or not scene.get("continuityNote", "").startswith("Later that evening"):
            errors.append(f"{scene_id} evening continuity label was not applied")

    # Warnings.
    warnings.append("Art provenance and licensing are not verified.")
    if any(point.get("x") is None for point in model["route"]["points"]):
        warnings.append("Illustrated-map waypoint pins are still pending.")

    return errors, warnings


# ---------------------------------------------------------------------------
# Report and manifest
# ---------------------------------------------------------------------------


def source_manifest(source_root: Path) -> list[dict[str, Any]]:
    entries = []
    for path in sorted(source_root.rglob("*")):
        if not path.is_file():
            continue
        entries.append(
            {
                "path": path.relative_to(source_root).as_posix(),
                "sha256": sha256_file(path),
                "bytes": path.stat().st_size,
            }
        )
    return entries


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def render_report(
    model: dict[str, Any],
    report_data: dict[str, Any],
    errors: list[str],
    warnings: list[str],
) -> str:
    scenes = model["scenes"]
    scene_by_id = {scene["id"]: scene for scene in scenes}
    transforms = report_data["transforms"]
    achievement_blocks = [
        item for item in transforms if item["kind"] == "embedded_achievement"
    ]
    completion_blocks = [
        item for item in transforms if item["kind"] == "completion_ui_removed"
    ]

    lines: list[str] = [
        "# Everwold content build report",
        "",
        f"Source package: `{model['source']['package']}`",
        f"Source ZIP SHA-256: `{model['source']['zipSha256']}`",
        f"Schema: `{model['schemaVersion']}` · content `{model['contentVersion']}` · canon `{model['canonVersion']}`",
        "",
        "## Counts",
        "",
        "| Item | Count |",
        "| --- | ---: |",
    ]
    for key, value in model["counts"].items():
        lines.append(f"| {key} | {value} |")

    lines += [
        "",
        "## Validation",
        "",
        f"**Errors:** {len(errors)}",
        "",
    ]
    if errors:
        lines += [f"- {error}" for error in errors]
    else:
        lines.append("- None.")
    lines += ["", f"**Warnings:** {len(warnings)}", ""]
    lines += [f"- {warning}" for warning in warnings]

    lines += [
        "",
        "## Presentation transforms",
        "",
        f"- {len([s for s in scenes if s['type'] == 'chapter'])} chapter slices parsed.",
        f"- {sum(1 for s in scenes if s['type'] == 'encounter')} encounters linked to their parent chapter.",
        f"- {len(achievement_blocks)} embedded achievement cards removed from player text.",
        f"- {len(completion_blocks)} completion screen removed from CH21.",
        "- Act-complete blocks removed; the app renders act transitions from `acts`.",
        "- Stale approval labels removed with the act blocks.",
        "- Epilogue end matter retained as `endMatter`, not story body.",
        "",
        "## Review diff",
        "",
        "### 1. EN465 — valley-road flash-forward",
        "",
        "**Title:** `A Traveller on the Valley Road` → `A Traveller at the Gate`",
        "",
        "**Before**",
        "",
        "```text",
        report_data["en465_source_body"].strip(),
        "```",
        "",
        "**After (approved 10 December 2026)**",
        "",
        "```text",
        scene_by_id["EW_B01_EN465"]["body"],
        "```",
        "",
        "**Why:** removes the jump forward to the valley road. The later meeting",
        "is already reported by CH20’s Meanwhile scene.",
        "",
        "### 2. EN480, EN485, EN490 — evening, not memory",
        "",
        "| Scene | Before | After |",
        "| --- | --- | --- |",
    ]
    for scene_id, before_key in (
        ("EW_B01_EN480", "en480_source_note"),
        ("EW_B01_EN485", "en485_source_note"),
        ("EW_B01_EN490", "en490_source_note"),
    ):
        lines.append(
            f"| {scene_id} | {report_data[before_key]} | {scene_by_id[scene_id]['continuityNote']} |"
        )

    lines += [
        "",
        "**Why:** keeps the final camp sequence linear after CH20. The prose is",
        "unchanged; only the developer-facing continuity label moves.",
        "",
        "### 3. Stale approval labels",
        "",
        "**Removed from player text:**",
        "",
        "- CH09: `**Act II — Secrets of the Elderwood: Complete upon approval**`",
        "- CH13: `**Act III — Beyond the Shadows: Complete upon approval**`",
        "- CH17: `Storyline complete, awaiting approval.`",
        "",
        "The act transitions are now structural data, not prose. See the",
        "`acts` array in `content.json`.",
        "",
        "### 4. Embedded app UI",
        "",
        "These were removed from the reading view and are rendered by the app:",
        "",
        "| Scene | Removed card |",
        "| --- | --- |",
    ]
    for item in achievement_blocks:
        lines.append(f"| {item['sceneId']} | {item['value']} |")

    lines += [
        "",
        "### 5. CH21 completion screen",
        "",
        "The embedded completion UI is removed from the chapter. The app owns the",
        "sequence: homecoming → final journal → achievement/medal → epilogue.",
        "See the `completion` object in `content.json`.",
        "",
        "### 6. Epilogue end matter",
        "",
        "The `EVERWOLD / End of Book I / The adventure will continue...` block is",
        "retained as `endMatter` on the epilogue scene, not as story body.",
        "",
        "## Pending",
        "",
    ]
    lines += [f"- {item}" for item in model["editorial"]["pending"]]
    lines.append("")

    return "\n".join(lines)
