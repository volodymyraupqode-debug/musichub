"""Independent reader check for the MIDI export fixtures (not run in CI).

Compares what an independent SMF reader read from a `.mid` fixture (the JSON printed by
`audiotoolbox-dump.swift`) with what the export intended (`<name>.expected.json`). Exits non-zero
and prints every difference when they disagree. Usage:

    python3 -I compare.py file.expected.json file.audiotoolbox.json

AudioToolbox moves tempo and time-signature events of the conductor track into its own tempo track
and turns note-on/note-off pairs into notes with a duration; everything else stays in its track.
"""

import json
import sys


def fail(problems):
    for problem in problems:
        print("  -", problem)
    sys.exit(1)


def main(expected_path, actual_path):
    with open(expected_path, encoding="utf-8") as handle:
        expected = json.load(handle)
    with open(actual_path, encoding="utf-8") as handle:
        actual = json.load(handle)
    problems = []

    if actual["resolution"] != expected["resolution"]:
        problems.append(f"resolution {actual['resolution']} != {expected['resolution']}")
    if len(actual["tracks"]) != len(expected["tracks"]):
        problems.append(f"track count {len(actual['tracks'])} != {len(expected['tracks'])}")

    tempo_track = actual["tempoTrack"]
    tempos = [(e["tick"], e["bpm"]) for e in tempo_track if e["type"] == "tempo"]
    want_tempos = [(tick, 60_000_000 / us) for tick, us in expected["tempo"]]
    if len(tempos) != len(want_tempos) or any(
        a[0] != b[0] or abs(a[1] - b[1]) > 1e-6 * b[1] for a, b in zip(tempos, want_tempos)
    ):
        problems.append(f"tempo {tempos} != {want_tempos}")

    signatures = [
        [e["tick"], e["data"][0], 2 ** e["data"][1]]
        for e in tempo_track + [x for t in actual["tracks"] for x in t]
        if e["type"] == "meta" and e["meta"] == 0x58
    ]
    if sorted(signatures) != sorted(expected["timeSignatures"]):
        problems.append(f"time signatures {signatures} != {expected['timeSignatures']}")

    keys = [
        [e["tick"], e["data"][0] - 256 if e["data"][0] > 127 else e["data"][0], e["data"][1] == 1]
        for e in tempo_track + [x for t in actual["tracks"] for x in t]
        if e["type"] == "meta" and e["meta"] == 0x59
    ]
    if sorted(keys) != sorted(expected["keySignatures"]):
        problems.append(f"key signatures {keys} != {expected['keySignatures']}")

    lengths = actual.get("trackLengths", [])
    want_lengths = [t["endTick"] for t in expected["tracks"]]
    if lengths != want_lengths:
        problems.append(f"End of Track ticks {lengths} != {want_lengths}")

    for index, (want, got) in enumerate(zip(expected["tracks"], actual["tracks"])):
        names = [bytes(e["data"]).decode("utf-8") for e in got if e["type"] == "meta" and e["meta"] == 3]
        if names != [want["name"]]:
            problems.append(f"track {index}: names {names} != {[want['name']]}")
        copyrights = [bytes(e["data"]).decode("utf-8") for e in got if e["type"] == "meta" and e["meta"] == 2]
        if copyrights != ([want["copyright"]] if "copyright" in want else []):
            problems.append(f"track {index}: copyright {copyrights}")
        controls = sorted(
            [e["tick"], e["status"], e["data1"], e["data2"] if e["status"] < 0xC0 else 0]
            for e in got
            if e["type"] == "channel"
        )
        if controls != sorted(want["controls"]):
            problems.append(f"track {index}: controls {controls} != {want['controls']}")
        notes = sorted(
            [e["tick"], e["channel"], e["key"], e["velocity"], e["duration"]]
            for e in got
            if e["type"] == "note"
        )
        if notes != sorted(want["notes"]):
            missing = [n for n in want["notes"] if n not in notes]
            extra = [n for n in notes if n not in want["notes"]]
            problems.append(f"track {index}: notes differ; missing {missing[:5]}, unexpected {extra[:5]}")
        others = [e for e in got if e["type"] not in ("note", "channel", "meta")]
        if others:
            problems.append(f"track {index}: unexpected events {others[:3]}")

    if problems:
        print(f"FAIL {actual_path}")
        fail(problems)
    notes = sum(len(t["notes"]) for t in expected["tracks"])
    print(
        f"ok {expected_path.rsplit('/', 1)[-1]}: {len(expected['tracks'])} tracks, {notes} notes, "
        f"{len(expected['tempo'])} tempo, {len(expected['timeSignatures'])} time and "
        f"{len(expected['keySignatures'])} key signatures"
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    main(sys.argv[1], sys.argv[2])
