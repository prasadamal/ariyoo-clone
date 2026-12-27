"""What to tap next in the phone's own camera app, read from Android's list of what is on screen (uiautomator dump). Used
by device-checks.sh: prints "x y : what", or nothing. First its own questions, then the tick under a photo, then the shutter.
"""
import re
import sys
import xml.etree.ElementTree as ET

NEXT = [
    r"^(next|got it|continue|skip|no thanks|don.t allow|deny|cancel)$",
    r"(done_button|btn_done|btn_confirm|photo_picker_done)$",
    r"(shutter_button|btn_shutter|shutter)$",
]


def main(path):
    try:
        nodes = list(ET.parse(path).getroot().iter("node"))
    except (ET.ParseError, OSError):
        return ""
    for wanted in NEXT:
        for node in nodes:
            for name in (node.get("text", ""), node.get("resource-id", ""), node.get("content-desc", "")):
                box = [int(n) for n in re.findall(r"-?\d+", node.get("bounds", ""))]
                # "Cancel" beside the shutter would close the camera: only a question's own words count, never an icon's.
                if name and re.search(wanted, name, re.I) and len(box) == 4 and box[2] > box[0] and box[3] > box[1]:
                    if wanted is NEXT[0] and name == node.get("content-desc", "") and not node.get("text"):
                        continue
                    return f"{(box[0] + box[2]) // 2} {(box[1] + box[3]) // 2} : {name}"
    return ""


if __name__ == "__main__":
    print(main(sys.argv[1]))
