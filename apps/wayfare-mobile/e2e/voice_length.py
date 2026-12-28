"""How long a voice note is, in seconds, from the header every .m4a has (its "mvhd" box). Used by device-checks.sh."""
import sys


def seconds(data):
    at = data.find(b"mvhd")
    if at < 0:
        return 0.0  # never finished: nothing can play it
    if data[at + 4] == 1:
        scale, length = data[at + 24:at + 28], data[at + 28:at + 36]
    else:
        scale, length = data[at + 16:at + 20], data[at + 20:at + 24]
    return int.from_bytes(length, "big") / (int.from_bytes(scale, "big") or 1)


if __name__ == "__main__":
    try:
        with open(sys.argv[1], "rb") as note:
            print(f"{seconds(note.read()):.1f}")
    except OSError:
        print("0.0")
