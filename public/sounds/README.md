# Ambience

All eight loops are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- **piano** (`hall.mp3`) is [Afternoon (Ambient Piano Solo) by Hakren](https://freesound.org/people/Hakren/sounds/418442/), the Freesound HQ MP3 preview with a 60 Hz high-pass filter, −3 dB gain and peak limiting, stereo at 128 kb/s.
- **keys** (`room.mp3`, electric keys), **birds** (`yard.mp3`, whistled bird calls), **harp**, **bells**, **marimba**, **strings** and **flute** are original Cabanon synthesizer pieces. The scores and renders are dedicated to CC0. No external samples. Recreate them from the repository root with `python3 scripts/compose.py` using NumPy and FFmpeg with libmp3lame. Each has one source channel encoded at 64 kb/s.

Run `python3 scripts/check-sounds.py` with NumPy and FFmpeg to check every name in shared/sounds.mjs. CI checks the final MP3s. Integrated loudness must be −31 to −26 LUFS to stay near the piano level. The maximum endpoint jump across channels must be below 0.001 full scale (−60 dBFS) before the mixer's 450 ms overlap. In each active 2,048-sample Hann window at 24 kHz (within 30 dB of peak window power), we measure the fraction of power between 105 Hz and 8 kHz in the ten strongest FFT bins. The median must reach 70%. Empty high bins cannot raise this ratio. The 85 ms windows keep the moving bird whistles concentrated (82%) while the filtered brown noise fixture reaches only 58%. The other seven loops exceed 93%. This screens for diffuse noise, but cannot distinguish every narrow-band hum from music or predict listening fatigue.

CI also runs `python3 scripts/check-sounds.py --brown-test`. FFmpeg generates a repeatable, faded, low-passed brown noise MP3 in a temporary directory. It must pass loudness and seam checks and fail the concentration test.

## Handling objects

Both clips come from the HQ MP3 preview of [Picking up and Putting Down Object.wav by mrh4hn](https://freesound.org/people/mrh4hn/sounds/426631/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Each is 400 ms, mono, high-passed at 90 Hz with short fades and encoded at 128 kb/s. FFmpeg ebur128 measurements include silence after the clip to complete the analysis window.

| File | Start | Gain | Integrated | True peak |
| --- | --- | --- | --- | --- |
| lift.mp3 | 1.565 s | +16 dB | −25.5 LUFS | −4.8 dBTP |
| set-down.mp3 | 6.145 s | −3 dB | −25.4 LUFS | −3.2 dBTP |
