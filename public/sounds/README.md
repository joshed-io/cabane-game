# Ambience

All eight loops are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- **hall** is [Afternoon (Ambient Piano Solo) by Hakren](https://freesound.org/people/Hakren/sounds/418442/), the Freesound HQ MP3 preview with a 60 Hz high-pass filter, −3 dB gain and peak limiting, stereo at 128 kb/s.
- **room** (electric keys), **yard** (whistled bird calls), **harp**, **bells**, **marimba**, **strings** and **flute** are original Cabanon synthesizer pieces. The scores and renders are dedicated to CC0. No external samples. Recreate them from the repository root with `python3 scripts/compose.py` using NumPy and FFmpeg with libmp3lame. Each has one source channel encoded at 64 kb/s.

Run `python3 scripts/check-sounds.py` with NumPy and FFmpeg to check every name in shared/sounds.mjs. CI checks the final MP3s. Integrated loudness must be −31 to −26 LUFS to stay near the piano level. The maximum endpoint jump across channels must be below 0.001 full scale (−60 dBFS) before the mixer's 450 ms overlap. Median spectral flatness must be below 0.01 across active windows (within 30 dB of peak window power). The geometric mean of bin powers divided by their arithmetic mean approaches one for a flat spectrum and zero for concentrated tones. The old room tone measured 0.147 and the old yard 0.051. This screen catches broadband beds but cannot predict taste or repeated listening fatigue.

## Handling objects

Both clips come from the HQ MP3 preview of [Picking up and Putting Down Object.wav by mrh4hn](https://freesound.org/people/mrh4hn/sounds/426631/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Each is 400 ms, mono, high-passed at 90 Hz with short fades and encoded at 128 kb/s. FFmpeg ebur128 measurements include silence after the clip to complete the analysis window.

| File | Start | Gain | Integrated | True peak |
| --- | --- | --- | --- | --- |
| lift.mp3 | 1.565 s | +16 dB | −25.5 LUFS | −4.8 dBTP |
| set-down.mp3 | 6.145 s | −3 dB | −25.4 LUFS | −3.2 dBTP |
