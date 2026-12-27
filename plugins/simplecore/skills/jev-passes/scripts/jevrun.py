#!/usr/bin/env python3
"""Run many Jev requests in parallel and write one answer line per item.

Input: a JSONL file; each line is {"id": str, "state": str|obj|list, "questions": {...},
"images": {"name": "path.png", ...}} ("images" optional; each name is usable in the state).
Output: <out>.jsonl with {"id", "answers"} or {"id", "error"}, and a statistics line on stdout.

Images are only read by jev-1.14.0 on the TypeSafe-compatible path, so that is the route used.
An image is read only when its name occurs, as written, in a value of the state or in a question:
the model refuses a request whose image is named nowhere, so nothing is sent while one is.
The model also refuses an image a side of which is under 280 or over 1568 pixels ("Invalid image
dimensions"): a PNG that is too low, such as the strip of a toolbar, is sent with white rows under it,
and nothing is sent while an image is too narrow or too large.
The key and base URL are read from the environment (TYPESAFE_API_KEY, TYPESAFE_BASE_URL).
"""
import argparse
import base64
import json
import os
import struct
import sys
import time
import urllib.error
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor

MODEL = "jev-1.14.0"
PRICE_PER_M = 0.04
# The least and the greatest side of an image the model reads, in pixels: of 270, 280, 1568 and 1569 it refused the
# first and the last, whatever the other side.
LEAST, MOST = 280, 1568
PNG = b"\x89PNG\r\n\x1a\n"


def sides(data):
    """The width and the height of a PNG or JPEG image; none of any other file."""
    if data.startswith(PNG):
        return struct.unpack(">II", data[16:24])
    at = 2
    while data[:2] == b"\xff\xd8" and at + 9 < len(data):
        mark, size = data[at + 1], struct.unpack(">H", data[at + 2:at + 4])[0]
        if 0xC0 <= mark <= 0xCF and mark not in (0xC4, 0xC8, 0xCC):
            height, width = struct.unpack(">HH", data[at + 5:at + 9])
            return width, height
        at += 2 + size
    return None


def lowered(data):
    """A PNG lower than the model reads, with white rows under it up to the least height; any other image as it is.

    A row is packed by the one above it and never by one below, so the rows of the image stay as they are packed."""
    width, height = sides(data) or (0, 0)
    if not data.startswith(PNG) or height >= LEAST or data[28] != 0:
        return data
    depth, color = data[24], data[25]
    row = (width * {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[color] * depth + 7) // 8
    chunks, at = [], len(PNG)
    while at < len(data):
        size = struct.unpack(">I", data[at:at + 4])[0]
        chunks.append((data[at + 4:at + 8], data[at + 8:at + 8 + size]))
        at += 12 + size
    white = b"\x00" + (b"\x00" if color == 3 else b"\xff") * row
    rows = zlib.decompress(b"".join(body for name, body in chunks if name == b"IDAT")) + white * (LEAST - height)
    out, packed = [PNG], False
    for name, body in chunks:
        if name == b"IDAT":
            if packed:
                continue
            body, packed = zlib.compress(rows), True
        elif name == b"IHDR":
            body = struct.pack(">II", width, LEAST) + body[8:]
        out.append(struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body)))
    return b"".join(out)


def refused(item):
    """The images of an item the model refuses for their sides, also after rows are added, each with its sides."""
    found = []
    for name, path in (item.get("images") or {}).items():
        with open(path, "rb") as fh:
            size = sides(lowered(fh.read()))
        if size and (min(size) < LEAST or max(size) > MOST):
            found.append(f"{name} {size[0]} x {size[1]}")
    return found


def build(item):
    body = {"model": MODEL, "state": item["state"], "questions": item["questions"]}
    images = item.get("images") or {}
    if images:
        body["assets"] = {}
        for name, path in images.items():
            with open(path, "rb") as fh:
                data = base64.b64encode(lowered(fh.read())).decode()
            fmt = "jpeg" if path.lower().endswith((".jpg", ".jpeg")) else "png"
            body["assets"][name] = {"type": "image", "format": fmt, "data_base64": data}
    return body


def texts(value):
    """Every string a state or a set of questions holds as a value; a key is none."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for inner in value.values():
            yield from texts(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from texts(inner)


def unnamed(item):
    """The images of an item that no value of its state and no question names."""
    said = "\n".join(texts([item.get("state"), item.get("questions")]))
    return [name for name in (item.get("images") or {}) if name not in said]


def call(item, base, key, timeout):
    req = urllib.request.Request(
        f"{base}/v1/systemone",
        data=json.dumps(build(item)).encode(),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "TypeSafe-Danger-Zone-Images": "true",
            "TypeSafe-Danger-Zone-Long-Context": "true",
        },
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                r = json.load(resp)
            return {"id": item["id"], "answers": r.get("answers"), "tokens": r.get("usage", {}).get("input_tokens", 0)}
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:300]
            if e.code < 500 and e.code != 429:
                return {"id": item["id"], "error": f"{e.code} {msg}"}
            err = f"{e.code} {msg}"
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            err = str(e)
        time.sleep(2 ** attempt)
    return {"id": item["id"], "error": err}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--timeout", type=int, default=120)
    a = ap.parse_args()
    key = os.environ.get("TYPESAFE_API_KEY")
    base = os.environ.get("TYPESAFE_BASE_URL")
    if not key or not base:
        sys.exit("TYPESAFE_API_KEY and TYPESAFE_BASE_URL must be set (source ~/.zshenv)")
    with open(a.input) as fh:
        items = [json.loads(line) for line in fh if line.strip()]
    bare = [(i["id"], unnamed(i)) for i in items]
    bare = [(ident, names) for ident, names in bare if names]
    if bare:
        shown = "; ".join(f"{ident}: {', '.join(names)}" for ident, names in bare[:5])
        sys.exit(
            f"nothing was sent: {len(bare)} of {len(items)} requests hold an image that no value of the state "
            f"and no question names, and the model refuses such a request ({shown}). "
            "Name each image in the state; a list of the names is enough."
        )
    apart = [(i["id"], refused(i)) for i in items]
    apart = [(ident, names) for ident, names in apart if names]
    if apart:
        shown = "; ".join(f"{ident}: {', '.join(names)}" for ident, names in apart[:5])
        sys.exit(
            f"nothing was sent: {len(apart)} of {len(items)} requests hold an image a side of which is under {LEAST} "
            f"or over {MOST} pixels, and the model refuses it ({shown}). Scale it, or put it on a larger ground."
        )
    questions = sum(len(i["questions"]) for i in items)
    t0 = time.time()
    with ThreadPoolExecutor(a.workers) as pool:
        results = list(pool.map(lambda i: call(i, base, key, a.timeout), items))
    secs = time.time() - t0
    with open(a.output, "w") as fh:
        for r in results:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    errors = sum(1 for r in results if "error" in r)
    tokens = sum(r.get("tokens", 0) for r in results)
    answered = sum(len(r["answers"] or {}) for r in results if "answers" in r)
    print(f"질문 {questions} · 답 {answered} · 오류 {errors} · {secs:.0f}초(초당 {len(items)/max(secs,1e-9):.1f}건) · ${tokens*PRICE_PER_M/1e6:.3f}")


if __name__ == "__main__":
    main()
