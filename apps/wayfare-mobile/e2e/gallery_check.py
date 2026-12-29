"""What to do next in Android's own photo picker, read from its list of what is on screen (uiautomator dump). Used by
device-checks.sh: prints "tap x y : what", "hold x y : what" or "go x y : what", or nothing. Two photos (or as many
as the third argument says) are chosen, then the button that hands them over. Newer phones show a photo picker (a tap chooses), older ones their file browser (the first
photo is held). On Android 7 to 9 that one opens on an empty page, "Recent": "go" is a step on the way to the photos there.
"""
import re
import sys
import xml.etree.ElementTree as ET

OURS = r"^wf-(gallery|clip)-\d"  # the names the check gave its photos: the file browser shows names, the photo picker doesn't
PHOTO = r"^(photo|video|gif|motion photo)\b.*\btaken\b|^media item"
HAND_OVER = r"^(add|done|open|select)( \(?\d+\)?)?$"


def main(path, chosen, wanted=2):
    try:
        nodes = list(ET.parse(path).getroot().iter("node"))
    except (ET.ParseError, OSError):
        return ""

    def box(node):
        found = [int(n) for n in re.findall(r"-?\d+", node.get("bounds", ""))]
        return found if len(found) == 4 and found[2] > found[0] and found[3] > found[1] else None

    def named(pattern):
        out = []
        for node in nodes:
            name = next((n for n in (node.get("text", ""), node.get("content-desc", "")) if n and re.search(pattern, n, re.I)), "")
            if name and box(node):
                out.append((box(node), name))
        return sorted(out, key=lambda x: (x[0][1], x[0][0]))

    def say(how, found):
        (left, top, right, bottom), name = found
        return f"{how} {(left + right) // 2} {(top + bottom) // 2} : {name}"

    if chosen >= wanted:
        done = named(HAND_OVER)
        return say("tap", done[-1]) if done else ""
    files = named(OURS)
    if files:
        return say("tap" if chosen else "hold", files[chosen]) if len(files) > chosen else ""
    if not chosen:
        places = named(r"^open from$")  # the file browser's list of places is open
        if places and named(r"^sdk_|^android sdk"):  # Android 11 lists no "Images" there: the phone's own folders
            return say("go", named(r"^sdk_|^android sdk")[0])
        folder = named(r"^pictures$")
        if folder:
            return say("go", folder[-1])
        # Where clips may be chosen too, Android 11 has buttons "Images" and "Videos" on the page itself; they only sift what is there.
        if named(r"^videos$") and named(r"^images$") and (places or not named(r"^show roots$")):
            return say("go", named(r"^images$")[0])
        if named(r"^no items$|^no matches in ") and named(r"^show roots$"):
            return say("go", named(r"^show roots$")[0])
    photos = named(PHOTO)
    if len(photos) <= chosen:  # no names at all: the square tiles, three or four in a row
        width = max((box(n)[2] for n in nodes if box(n)), default=0)
        tiles = {tuple(box(n)) for n in nodes if box(n) and "com.android" not in n.get("resource-id", "")}
        photos = sorted(((b, "a square tile") for b in tiles
                         if abs((b[2] - b[0]) - (b[3] - b[1])) <= 6 and width * 0.2 < b[2] - b[0] < width * 0.4), key=lambda x: (x[0][1], x[0][0]))
    return say("tap", photos[chosen]) if len(photos) > chosen else ""


if __name__ == "__main__":
    print(main(*sys.argv[1:2], *map(int, sys.argv[2:])))
