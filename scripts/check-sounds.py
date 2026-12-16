"""Measure the shipped MP3s with ffmpeg and numpy. Run from the repo root."""
import json
import subprocess
import sys
from tempfile import TemporaryDirectory
from pathlib import Path

import numpy as np


def check(path, expect_noise=False):
    rate = 24000
    result = subprocess.run([
        'ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128',
        '-ac', '2', '-ar', str(rate), '-f', 'f32le', '-'
    ], check=True, capture_output=True)
    level = float(result.stderr.decode().rsplit('I:', 1)[1].split()[0])
    channels = np.frombuffer(result.stdout, dtype='<f4').reshape(-1, 2)
    samples = channels.mean(axis=1)
    # Hann windows of 85 ms keep even the sweeping bird calls concentrated.
    # Skip rumble below 105 Hz and the encoder rolloff above 8 kHz.
    n = 2048
    frames = samples[:len(samples)//n*n].reshape(-1, n)
    power = abs(np.fft.rfft(frames * np.hanning(n)))[:, 9:683] ** 2
    energy = power.mean(axis=1)
    active = energy > energy.max() * 0.001
    bands = power[active]
    peaks = np.partition(bands, -10, axis=1)[:, -10:]
    share = np.median(peaks.sum(axis=1) / bands.sum(axis=1))
    # Require quiet endpoints even without the mixer's extra overlap.
    seam = abs(channels[-1] - channels[0]).max()
    tonal = share >= 0.70
    levels_ok = -31 <= level <= -26 and seam < 0.001
    ok = tonal and levels_ok
    print(path.stem, f'{len(samples)/rate:.2f}s', path.stat().st_size, level,
          f'top10={share:.4f} seam={seam:.6f}', 'ok' if ok else 'FAIL')
    if expect_noise:
        # A broken fixture or a refusal for loudness alone cannot pass CI.
        if ok or not (0 < share and levels_ok):
            raise RuntimeError('Expected only the concentration check to reject brown noise')
        print('Brown noise rejected as expected')
    return ok


if sys.argv[1:] == ['--brown-test']:
    with TemporaryDirectory() as folder:
        path = Path(folder) / 'brown.mp3'
        subprocess.run([
            'ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i',
            'anoisesrc=d=30:c=brown:a=0.5:r=32000:seed=21', '-af',
            'lowpass=f=2500,lowpass=f=2500,volume=-6dB,afade=t=in:d=1,afade=t=out:st=29:d=1',
            '-ac', '1', '-b:a', '64k', path
        ], check=True)
        check(path, expect_noise=True)
    sys.exit(0)

files = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import { sounds, soundFile } from './shared/sounds.mjs';"
    "console.log(JSON.stringify(Object.fromEntries(Object.keys(sounds).map(id => [id, soundFile(id)]))))"
]))
names = sys.argv[1:] or files
sys.exit(not all([check(Path('public/sounds') / (files.get(name, name) + '.mp3')) for name in names]))
