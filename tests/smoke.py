"""Synthetic smoke check; no sample photos, models or network."""
from io import BytesIO
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageCms

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import photo
from pq import pq, unpq


def main():
    ImageCms.getOpenProfile(BytesIO(photo.P3))
    ImageCms.getOpenProfile(BytesIO(photo.LINEAR))
    assert np.allclose(unpq(pq(np.array([0.18, 1.0, 2.0]))), [0.18, 1.0, 2.0])
    with tempfile.TemporaryDirectory() as work:
        source, gain, out = (Path(work) / n for n in ("source.jpg", "gain.jpg", "output.jpg"))
        Image.new("RGB", (16, 12), (90, 110, 180)).save(source)
        Image.new("L", (8, 6), 128).save(gain)
        arr = photo.decode(source)
        assert arr.shape == (12, 16, 3) and arr.dtype == np.uint16
        subprocess.run([str(ROOT / "packhdr.exe"), str(source), str(gain), "2.0", str(out)], check=True)
        assert b"MPF\0" in out.read_bytes()
        assert b"hdr-gain-map" in out.read_bytes()
        with Image.open(out) as base:
            assert base.size == (16, 12)
            base.load()
    print("PASS: ICC profiles, JPEG to RGB16 P3, PQ round-trip and gain-map JPEG container")


if __name__ == "__main__":
    main()
