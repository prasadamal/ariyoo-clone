"""Writes a copy of a test photo or clip that was taken at a given moment, as a phone's camera would have it. Used by
device-checks.sh: dated.py <fixture> <copy> <time where the phone is, 2026-12-26T22:52> <its distance from world time, +0530>
A photo carries the phone's own clock (EXIF DateTimeOriginal), a clip world time (seconds since 1904, in its "mvhd").
"""
import sys
from datetime import datetime, timezone

fixture, copy, when, zone = sys.argv[1:5]
at = datetime.strptime(when + zone, "%Y-%m-%dT%H:%M%z")
data = open(fixture, "rb").read()
if fixture.endswith(".jpg"):
    old, new = b"2001:01:01 00:00:00", at.strftime("%Y:%m:%d %H:%M:%S").encode()
    assert data.count(old) == 1, "the photo's own time isn't where it was"
    data = data.replace(old, new)
else:
    start = data.index(b"mvhd") + 4
    assert data[start] == 0, "a clip with 64-bit times"
    seconds = int((at.astimezone(timezone.utc) - datetime(1904, 1, 1, tzinfo=timezone.utc)).total_seconds())
    data = data[: start + 4] + seconds.to_bytes(4, "big") + data[start + 8 :]
open(copy, "wb").write(data)
