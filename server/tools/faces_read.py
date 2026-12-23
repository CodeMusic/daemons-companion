#!/usr/bin/env python3
"""C-577: THE FACE READER a node of THE MESH runs for the hub's "faces" jobs (server/src/machine/facesrun.ts).

    python faces_read.py --out faces.json p0=/work/in-p0 p1=/work/in-p1
    python faces_read.py --ready          # exit 0 if this python can read faces now, with nothing to fetch

For each picture: every face in it -- its box, how sure the model is, where its mouth is, and its direction (the
embedding the hub groups people by, server/src/hoard/faces.ts) -- written as one JSON file. Places are fractions of the
picture, so they hold whatever size it is shown at.

The model is insightface's buffalo_l, on the CPU, and it must ALREADY be on this machine (~/.insightface/models/buffalo_l):
this script fetches nothing and this repository ships no model. insightface publishes that model for non-commercial
use only: a household reading its own pictures is that; anything sold is not. It reads only the pictures it is named, writes only --out, and keeps nothing: a face's
embedding goes back to the hub and nowhere else.
Setup, once, by whoever keeps the machine: python3 -m venv <venv> && <venv>/bin/pip install insightface onnxruntime
opencv-python-headless numpy, then let insightface fetch buffalo_l once; name <venv>/bin/python to the node as MESH_FACES_PY.
"""
import base64, json, math, os, re, sys

MODEL = "buffalo_l"
MODEL_DIR = os.path.join(os.path.expanduser("~"), ".insightface", "models", MODEL)
MOST = 64                      # faces read from one picture


def clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, float(v)))


def mouth_of(lips, left, right, bottom, W, H):
    """The mouth, as fractions of the picture: its centre (x, y), its width (of W), its tilt (radians), and the drop
    from it to the chin (of H). `lips` are the lip landmarks, `left` and `right` the mouth's corners, `bottom` the
    lower edge of the face's box."""
    cx = sum(p[0] for p in lips) / len(lips)
    cy = sum(p[1] for p in lips) / len(lips)
    return {"x": clamp(cx / W), "y": clamp(cy / H),
            "w": clamp(math.hypot(right[0] - left[0], right[1] - left[1]) / W, 0.0, 0.8),
            "ang": math.atan2(right[1] - left[1], right[0] - left[0]),
            "chin": clamp(max(1.0, bottom - cy) / H, 0.0, 0.6)}


def face_said(box, det, emb, mouth, W, H):
    """One face as the hub reads it: its box kept inside the picture, its direction as base64 of 32-bit floats."""
    x1, y1, x2, y2 = (float(v) for v in box)
    x, y = clamp(x1 / W), clamp(y1 / H)
    return {"x": x, "y": y, "w": clamp(x2 / W) - x, "h": clamp(y2 / H) - y, "det": clamp(det),
            "emb": base64.b64encode(emb).decode("ascii"), "mouth": mouth}


def named(args):
    """The pictures named on the command line, <plain name>=<path>."""
    out = {}
    for a in args:
        name, sep, path = a.partition("=")
        if not sep or not re.fullmatch(r"[a-z0-9]{1,40}", name) or not path:
            raise SystemExit("faces_read: a picture is named <plain name>=<path>")
        out[name] = path
    return out


def ready():
    """Can this python read faces now, with nothing to fetch? The libraries, and the model's files on this machine."""
    try:
        import cv2, insightface, numpy, onnxruntime  # noqa: F401
    except Exception as e:
        return "this python has no face reader (%s)" % e
    if not (os.path.isdir(MODEL_DIR) and any(f.endswith(".onnx") for f in os.listdir(MODEL_DIR))):
        return "the face model is not on this machine (%s)" % MODEL_DIR
    return ""


def main(argv):
    if argv[:1] == ["--ready"]:
        why = ready()
        if why:
            raise SystemExit("faces_read: " + why)
        return
    if len(argv) < 3 or argv[0] != "--out":
        raise SystemExit(__doc__)
    out, pictures = argv[1], named(argv[2:])
    why = ready()
    if why:
        raise SystemExit("faces_read: " + why)
    import cv2
    import numpy as np
    from insightface.app import FaceAnalysis
    fa = FaceAnalysis(name=MODEL, providers=["CPUExecutionProvider"])
    fa.prepare(ctx_id=-1, det_size=(640, 640))
    said = {}
    for name, path in pictures.items():
        img = cv2.imdecode(np.fromfile(path, dtype=np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            raise SystemExit("faces_read: %s is not a picture this reader opens" % name)
        H, W = img.shape[:2]
        faces = sorted(fa.get(img), key=lambda f: -float((f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1])))[:MOST]
        rows = []
        for f in faces:
            L = getattr(f, "landmark_2d_106", None)
            mouth = None
            if L is not None and f.kps is not None:
                mouth = mouth_of(L[52:72].tolist(), f.kps[3].tolist(), f.kps[4].tolist(), float(f.bbox[3]), W, H)
            rows.append(face_said(f.bbox.tolist(), float(f.det_score), f.normed_embedding.astype("<f4").tobytes(), mouth, W, H))
        said[name] = {"w": W, "h": H, "faces": rows}
    tmp = out + ".part"
    with open(tmp, "w") as fh:
        json.dump({"model": MODEL, "pictures": said}, fh)
    os.replace(tmp, out)


if __name__ == "__main__":
    main(sys.argv[1:])
