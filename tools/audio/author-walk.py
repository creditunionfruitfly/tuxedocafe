"""Pocketful of Sun • original 24-bar trio for Linden Row. No sampled material."""
import json
import runpy
from pathlib import Path


def author(spec, root, output):
    # Bass, inner electric piano voices, and vibes with entrances in swung eighths.
    # Leave windows of silence at the door and between the three eight-bar phrases.
    form = [
        (41, (57, 62, 67), [(1, 72, 2), (4, 69, 1), (5, 74, 2)]),
        (40, (55, 60, 62), [(2, 67, 3)]),
        (38, (53, 60, 64), [(0, 65, 1), (3, 69, 2), (6, 72, 1)]),
        (44, (55, 60, 63), [(1, 70, 4)]),
        (43, (53, 58, 62), [(3, 69, 1), (4, 65, 2)]),
        (46, (57, 62, 65), [(1, 67, 2), (5, 74, 1)]),
        (45, (55, 60, 64), [(0, 72, 3), (5, 67, 2)]),
        (36, (58, 62, 65), []),
        (46, (57, 62, 65), [(2, 69, 1), (3, 70, 1), (4, 77, 3)]),
        (49, (56, 60, 65), [(0, 75, 3), (5, 68, 2)]),
        (48, (55, 60, 64), [(1, 67, 2), (4, 76, 2)]),
        (47, (57, 62, 66), [(0, 74, 2), (3, 69, 1), (6, 66, 1)]),
        (43, (53, 58, 62), [(1, 65, 4)]),
        (42, (52, 58, 61), []),
        (41, (57, 60, 64), [(3, 64, 1), (4, 69, 1), (6, 72, 2)]),
        (45, (55, 60, 64), [(2, 67, 3)]),
        (38, (53, 60, 64), [(1, 72, 2), (4, 69, 1), (5, 74, 2)]),
        (43, (53, 59, 64), [(2, 76, 3)]),
        (46, (57, 62, 65), [(0, 77, 1), (3, 74, 2), (6, 69, 1)]),
        (39, (55, 60, 62), [(1, 67, 3), (5, 65, 1)]),
        (40, (55, 60, 62), [(1, 64, 1), (4, 67, 2)]),
        (43, (53, 58, 62), [(0, 69, 2), (3, 65, 1), (5, 62, 2)]),
        (36, (52, 58, 62), [(2, 60, 1), (3, 67, 2)]),
        (41, (57, 62, 67), [(0, 65, 3)]),
    ]
    assert len(form) == spec['bars']
    parts = {0: [], 1: [], 2: []}
    for bar, (bass, chord, line) in enumerate(form):
        def tick(step):
            return bar * 1920 + step * 240 + (step % 2) * 32

        def note(ch, step, pitch, length, velocity, delay=0):
            parts[ch].append((tick(step) + delay, 2, bytes((144 + ch, pitch, velocity))))
            parts[ch].append((tick(step + length) - 42, 1, bytes((128 + ch, pitch, 0))))

        note(2, 0, bass, 3, 53)
        if bar % 4 != 3:
            note(2, 4 if bar % 2 else 5, bass + (7 if bar % 3 else 12), 2, 39)
        for i, pitch in enumerate(chord):
            note(1, 1 if bar % 2 else 0, pitch, 3, 41 - i, i * 9)
            if bar % 4 != 3 and i != 1:
                note(1, 5 if bar % 2 else 6, pitch, 1, 34, i * 6)
        for step, pitch, length in line:
            note(0, step, pitch, length, 48 + length * 2, 12)
    write = runpy.run_path(str(root / 'tools/audio/author-extra-cues.py'))['write_cue']
    write(spec, root, output, parts, len(form) * 1920,
          'Swinging electric piano and upright bass accompany a wandering vibraphone.',
          'tools/audio/author-walk.py', '2026-12-14')
    sidecar = spec['file'] + '.prov.yaml'
    (output / sidecar).write_bytes((root / 'audio/cues' / sidecar).read_bytes())


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    spec = next(t for t in json.loads((root / 'audio/music.json').read_text())['tracks'] if t['id'] == 'linden_walk')
    author(spec, root, root / 'public/assets/audio')
