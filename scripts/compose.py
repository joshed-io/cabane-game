"""Original Cabanon miniatures, dedicated to CC0 1.0. No sampled audio.
Run from the root with numpy and FFmpeg. Hall is a separate recording.
"""
import subprocess
import numpy as np

rate = 32000
tau = 2 * np.pi


def save(name, wave):
    wave *= 0.6 / abs(wave).max()
    args = ['ffmpeg', '-hide_banner', '-nostats', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-']
    data = wave.astype('<f4').tobytes()
    report = subprocess.run(args + ['-af', 'ebur128', '-f', 'null', '-'],
                            input=data, capture_output=True, check=True)
    level = float(report.stderr.decode().rsplit('I:', 1)[1].split()[0])
    subprocess.run(args + ['-loglevel', 'error', '-af', f'volume={-28-level}dB',
                           '-b:a', '64k', '-y', f'public/sounds/{name}.mp3'], input=data, check=True)


# Each phrase is a bass line and a pattern of (beat, scale degree, strength).
# Partial ratios, attack and ring time give each instrument its own envelope.
def score(name, root, bass, pattern, partials, attack, decay, beat):
    wave = np.zeros(round((beat*8*len(bass)+6)*rate))
    for bar, base in enumerate(bass):
        for i, (start, degree, gain) in enumerate(pattern):
            if i and (bar*3+i) % 11 == 0:
                continue
            d = base + degree + (2 if i == 2 and bar % 4 == 2 else 0)
            octaves, index = divmod(d, 7)
            pitch = root + 12*octaves + [0, 2, 4, 5, 7, 9, 11][index]
            freq = 440 * 2**((pitch-69)/12)
            pos = round((0.55 + (bar*8 + start)*beat)*rate)
            t = np.arange(min(round(7*decay*rate), len(wave)-pos))/rate
            for ratio, amp in partials:
                env = (1-np.exp(-t/attack))*np.exp(-t*ratio**0.6/decay)
                wave[pos:pos+len(t)] += gain*amp*env*np.sin(tau*freq*ratio*t)
    # A quiet reflection, followed by space for the final chord to settle.
    wave[4600:] += wave[:-4600]*0.13
    wave[-rate*3:] *= np.linspace(1, 0, rate*3)**2
    save(name, wave)


score('room', 48, [0,-2,-4,-3,0,2,-2,-4,-3,-1,-4,0],
      [(0,0,.7),(.1,4,.43),(1.6,9,.42),(4,7,.54),(5,4,.3)],
      [(1,1),(2,.18),(3,.08),(4.01,.04)], .055, 1.5, .94)
score('harp', 50, [0,3,5,4,0,2,3,4,5,2,3,0],
      [(0,0,.7),(.55,4,.5),(1,7,.4),(1.52,9,.34),(2,11,.33),(4,9,.37),(5,7,.35),(6,4,.36)],
      [(1,1),(2,.42),(3,.22),(4,.1),(5,.12)], .009, .95, .77)
score('bells', 55, [0,4,2,5,3,0,3,4,2,0],
      [(0,0,.63),(2,7,.32),(3.5,4,.43),(6,2,.34)],
      [(1,1),(2.01,.38),(2.75,.13),(4.2,.07)], .012, 1.9, 1.12)
score('marimba', 46, [0,2,3,4,5,4,3,2,0,4,5,3,4,0],
      [(0,0,.65),(.75,7,.4),(1.5,4,.55),(3,9,.4),(4,0,.56),(5.5,4,.46),(6,7,.3)],
      [(1,1),(4,.3),(9.2,.12)], .006, .38, .68)
score('strings', 43, [0,3,2,-2,-1,0,3,4,5,0],
      [(0,0,.65),(.3,4,.46),(1,9,.27),(4,7,.39)],
      [(1,1),(1.003,.46),(2,.42),(3,.23),(4,.12),(5,.09),(6,.06)], .8, 2.3, 1.18)
score('flute', 60, [0,2,4,3,2,0,-2,-3,-1,0],
      [(0,0,.58),(1.2,2,.46),(2,4,.5),(4.5,3,.43),(5.4,2,.47)],
      [(1,1),(2,.11),(3,.04)], .095, .65, .98)

# Two whistling birds answering each other, with no background recording.
yard = np.zeros(96*rate)
for i, second in enumerate([1, 4, 9, 17, 19, 26, 34, 39, 43, 52, 55, 62, 70, 72, 81, 89]):
    for j in range(2+i%4):
        pos = round((second+j*(.24+.05*(i%2)))*rate)
        t = np.arange(round(rate*(.17+.06*(i%2))))/rate
        u = t/t[-1]
        f = 1260+340*(i%2)+125*np.sin(i+j)+420*np.sin(np.pi*u+j*.7)
        yard[pos:pos+len(t)] += (.55+.25*np.cos(i))*np.sin(tau*np.cumsum(f)/rate)*np.sin(np.pi*u)**2
save('yard', yard)
