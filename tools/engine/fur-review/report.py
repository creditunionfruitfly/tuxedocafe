"""Certify capture errors, compare submissions, and assemble a compact report.

Arguments: baseline.json final.json baseline-cert.json baseline-time.json final-time.json output.json
"""
import json
import sys
from pathlib import Path

baseline, final, certified, baseline_time, final_time = [
    json.loads(Path(path).read_text()) for path in sys.argv[1:6]
]
assert len(baseline) == len(final) == 20, 'Incomplete five-tier capture'
for capture in baseline + final + certified:
    assert not capture['errors'], capture['errors']
    assert capture['glError'] == 0, capture

rows = []
for before, after in zip(baseline, final):
    for key in ['tier', 'view', 'castMode', 'camera', 'residents']:
        assert before[key] == after[key], f'Unmatched {key}'
    rows.append({key: before[key] for key in ['tier', 'view', 'castMode', 'calls', 'triangles']} | {
        'deltaCalls': after['calls'] - before['calls'],
        'deltaTriangles': after['triangles'] - before['triangles'],
        'baselineGL': 0, 'phase1GL': 0, 'errors': [],
    })

memory = []
for tier in ['desktop', 'phone', 'low']:
    before = next(row for row in certified if row['tier'] == tier)
    after = next(row for row in final if row['tier'] == tier and row['castMode'] == 'residents')
    assert before['geometryAttributes'] == after['geometryAttributes'], 'Geometry attributes changed'
    maps = after['memory']['textures']
    phases = [texture for texture in maps if texture['dataBytes'] > 0]
    assert len(maps) == 32 and len(phases) == 8, 'Missing resident samplers'
    assert after['memory']['chartBytes'] == 0, 'Unexpected chart geometry allocation'
    memory.append({
        'tier': tier, 'addedGeometryAttributes': [], 'chartBytes': 0,
        'uniqueFurTextures': len(maps), 'residentPhaseTextures': len(phases),
        'furMipBytes': sum(texture['mipBytes'] for texture in maps),
        'phaseDataBytes': sum(texture['dataBytes'] for texture in phases),
    })

for run in baseline_time + final_time:
    assert not run['errors'] and run['timing']['glError'] == 0
before, after = baseline_time[0]['timing'], final_time[0]['timing']
report = {
    'baseline': '9603852f6ab732be19b4a9a443b80c0103940411',
    'candidate': 'strand-fur-v8 integrated phase',
    'seed': 'cafe', 'hand': False, 'viewport': [960, 720], 'pixelRatio': 1,
    'pose': 'rest: no simulation ticks',
    'camera': {view: next(row['camera'] for row in final if row['view'] == view)
               for view in ['standard', 'wide']},
    'render': 'production createRenderer; native shadows and composite included; no adaptation',
    'rows': rows, 'memory': memory,
    'timing': {
        'tier': 'phone', 'renderer': 'Chromium SwiftShader software WebGL2',
        'method': 'sequential baseline then candidate; 5 warmups, 20 frames; gl.finish and displayed 1x1 readPixels per frame',
        'baseline': before, 'candidate': after,
        'medianDeltaMs': after['median'] - before['median'],
        'limitation': 'Software rendering comparison, not physical-phone performance certification',
    },
}
Path(sys.argv[6]).write_text(json.dumps(report, indent=2) + '\n')
