"""A row of labels on the phone's screen (the days of a moment, the kinds of an expense, the labels of a note), read
from Android's own list of what is on screen (uiautomator dump). Used by device-checks.sh.

    row_check.py row    now.xml '^Day [0-9]+ · '    the labels in sight, from left to right: "Day 9 · … | Day 8 · …"
    row_check.py chosen now.xml '^(Address|Other)$'  the labels that say they are chosen
    row_check.py at     now.xml '^Day [0-9]+ · ' '^Day 3 · '   where that label of the row can be tapped: "540 1210"
    row_check.py moved  now.xml '^Day [0-9]+ · ' before.xml    how far the row has gone to the left since then: "530"
"""
import re
import sys
import xml.etree.ElementTree as ET


def bounds(node):
    found = re.fullmatch(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", node.get("bounds", ""))
    return tuple(map(int, found.groups())) if found else (0, 0, 0, 0)


def words(node):
    return (node.get("text") or node.get("content-desc") or "").strip()


def in_sight(node, edge=None):
    """Every node, with the part of it that shows. Android also lists a label that has just left its row, as if it stood
    beside the row, where nothing is drawn: so it is cut off at the edge of what scrolls."""
    box = bounds(node)
    if edge:
        box = (max(box[0], edge[0]), max(box[1], edge[1]), min(box[2], edge[2]), min(box[3], edge[3]))
    yield node, box
    for child in node:
        yield from in_sight(child, box if "ScrollView" in node.get("class", "") else edge)


def edges(path, wanted):
    """Where the labels of the row begin and end, as far as those ends are in sight."""
    seen = {}
    for node, box in in_sight(ET.parse(path).getroot()):
        whole = bounds(node)
        if node.get("text") and wanted.search(words(node)) and box[2] > box[0]:
            seen.update({(words(node), side): whole[side] for side in (0, 2) if whole[side] == box[side]})
    return seen


def main(what, path, pattern, label=""):
    if what == "moved":
        now, before = edges(path, re.compile(pattern)), edges(label, re.compile(pattern))
        return " ".join(sorted({str(before[end] - now[end]) for end in before if end in now})) or "?"
    try:
        root = ET.parse(path).getroot()
    except (ET.ParseError, OSError):
        return ""
    wanted = re.compile(pattern)
    # Only what a finger could reach: a sliver at the edge is no label in sight.
    labels = [(box, words(n)) for n, box in in_sight(root) if wanted.search(words(n))]
    lines = {}
    for box, text in labels:
        if box[2] - box[0] > 24 and box[3] - box[1] > 8:
            lines.setdefault((box[1] + box[3]) // 2 // 40, []).append((box[0], box, text))
    # The page behind the panel can name a day too: the row is the line with the most labels, the lowest if in doubt.
    line = sorted(max(lines.items(), key=lambda x: (len({text for _, _, text in x[1]}), x[0]))[1]) if lines else []
    if what == "row":
        return " | ".join(dict.fromkeys(text for _, _, text in line))
    if what == "at":
        here = [box for _, box, text in line if re.search(label, text)]
        if not here:
            return ""
        x1, y1, x2, y2 = here[0]
        return f"{(x1 + x2) // 2} {(y1 + y2) // 2}"
    # The label itself or the button around it says that it is chosen.
    chosen = []
    for button in root.iter("node"):
        if button.get("selected") != "true":
            continue
        for node in button.iter("node"):
            if wanted.search(words(node)) and words(node) not in chosen:
                chosen.append(words(node))
    return " | ".join(chosen)


if __name__ == "__main__":
    print(main(*sys.argv[1:5]))
