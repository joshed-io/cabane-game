"""Measure the shipped MP3s with ffmpeg and numpy. Run from the repo root."""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np


def check(path):
    rate = 24000
    result = subprocess.run([
        'ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128',
        '-ac', '2', '-ar', str(rate), '-f', 'f32le', '-'
    ], check=True, capture_output=True)
    level = float(result.stderr.decode().rsplit('I:', 1)[1].split()[0])
    channels = np.frombuffer(result.stdout, dtype='<f4').reshape(-1, 2)
    samples = channels.mean(axis=1)
    # Median power flatness over active 85 ms windows, excluding DC, rumble
    # and the encoder's low-pass band. A pure tone occupies very few bins.
    n = 2048
    frames = samples[:len(samples)//n*n].reshape(-1, n)
    power = abs(np.fft.rfft(frames * np.hanning(n)))[:, 9:683] ** 2
    energy = power.mean(axis=1)
    active = energy > energy.max() * 0.001
    flat = np.median(np.exp(np.log(power[active] + 1e-20).mean(axis=1)) / energy[active])
    # Require quiet endpoints even without the mixer's extra overlap.
    seam = abs(channels[-1] - channels[0]).max()
    ok = flat < 0.01 and -31 <= level <= -26 and seam < 0.001
    print(path.stem, f'{len(samples)/rate:.2f}s', path.stat().st_size, level,
          f'flatness={flat:.3g} seam={seam:.6f}', 'ok' if ok else 'FAIL')
    return ok


names = sys.argv[1:] or json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import { sounds } from './shared/sounds.mjs'; console.log(JSON.stringify(Object.keys(sounds)))"
]))
sys.exit(not all([check(Path('public/sounds') / (name + '.mp3')) for name in names]))
