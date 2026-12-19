# Genera una pista musical original (pop suave, 80 BPM, 1 compás = 3 s) sincronizada con el video.
import numpy as np, wave
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100; DUR = 49.5; N = int(SR * DUR)
BEAT = 0.75; BAR = 3.0
rng = np.random.default_rng(3)
mix = {k: np.zeros(N) for k in ('pad', 'pluck', 'bass', 'drums', 'fx')}
f = lambda m: 440 * 2 ** ((m - 69) / 12)
def add(buf, start, sig):
    i = int(start * SR); j = min(N, i + len(sig))
    if i < N: buf[i:j] += sig[:j - i]
def tt(d): return np.arange(int(d * SR)) / SR
def hp(x, fc): return sosfilt(butter(2, fc, 'hp', fs=SR, output='sos'), x)
def lp(x, fc): return sosfilt(butter(2, fc, 'lp', fs=SR, output='sos'), x)

chords = [([53, 57, 60, 64], 41),   # Fmaj7
          ([52, 57, 60, 64], 45),   # Am7 (voz cercana)
          ([53, 57, 60, 62], 38),   # Dm7
          ([53, 57, 58, 62], 46)]   # Bbmaj7
END = 48.0                          # último compás termina acá
nbars = int(np.ceil(END / BAR))
for b in range(nbars):
    notes, root = chords[b % 4]; t0 = b * BAR
    # pad
    t = tt(BAR + 1.2); env = np.minimum(1, t / .5) * np.exp(-np.maximum(0, t - BAR) * 4)
    for m in notes:
        for det in (-.0025, 0, .0025):
            ph = 2 * np.pi * f(m) * (1 + det) * t
            add(mix['pad'], t0, .035 * env * (np.sin(ph) + .25 * np.sin(2 * ph)))
    # arpegio tipo campanita (corcheas)
    pat = [0, 1, 2, 3, 2, 1, 3, 2]
    for k, idx in enumerate(pat):
        st = t0 + k * BEAT / 2
        if st > END: break
        m = notes[idx] + 12 + (12 if k in (3, 6) else 0)
        t = tt(1.4); fr = f(m)
        sig = np.sin(2 * np.pi * fr * t) + .35 * np.sin(2 * np.pi * 2 * fr * t) * np.exp(-t * 9) + .12 * np.sin(2 * np.pi * 3 * fr * t) * np.exp(-t * 14)
        env = np.minimum(1, t / .004) * np.exp(-t * 4.5)
        add(mix['pluck'], st, (.11 if k % 2 == 0 else .08) * sig * env)
    # bajo (entra con la batería)
    if t0 >= 6:
        for st, d in ((0, 1.1), (1.5, .6), (2.25, .7)):
            t = tt(d); env = np.minimum(1, t / .01) * np.exp(-t * 2.2) * np.minimum(1, (d - t) / .05)
            ph = 2 * np.pi * f(root) * t
            add(mix['bass'], t0 + st, .32 * env * (np.sin(ph) + .2 * np.sin(2 * ph)))
    # batería de 6 s a 36 s
    if 6 <= t0 < END:
        for st in (0, 1.125, 1.5):                       # bombo
            t = tt(.45); fr = 48 + 100 * np.exp(-t * 32)
            add(mix['drums'], t0 + st, .55 * np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 7.5))
        for st in (BEAT, 3 * BEAT):                      # clap
            t = tt(.3); n = hp(rng.standard_normal(len(t)), 900)
            env = sum(np.exp(-np.maximum(0, t - o) * 22) * (t >= o) for o in (0, .012, .024))
            add(mix['drums'], t0 + st, .12 * n * env)
        for k in range(8):                               # hi-hat
            t = tt(.08); n = hp(rng.standard_normal(len(t)), 7000)
            add(mix['drums'], t0 + k * BEAT / 2, (.05 if k % 2 else .03) * n * np.exp(-t * 55))

# efectos: brillito mágico en el logo y en el cierre, subida antes del "drop"
def chime(st, base=84):
    for k, m in enumerate([base, base + 4, base + 7, base + 12, base + 16]):
        t = tt(1.6); fr = f(m)
        add(mix['fx'], st + k * .07, .07 * np.sin(2 * np.pi * fr * t) * np.exp(-t * 3.5) * np.minimum(1, t / .003))
chime(0.75); chime(1.9, 89); chime(24.3, 89); chime(44.2, 84)
# subida antes de las fotos de pies
t = tt(1.2); add(mix['fx'], 25.8, hp(rng.standard_normal(len(t)), 2000) * (t / 1.2) ** 2.5 * .1)
t = tt(1.5); n = rng.standard_normal(len(t))
riser = hp(n, 1500) * (t / 1.5) ** 2.5 * .16
add(mix['fx'], 4.5, riser)
t = tt(1.2); add(mix['fx'], 6.0, .5 * np.sin(2 * np.pi * np.cumsum(40 + 60 * np.exp(-t * 6)) / SR) * np.exp(-t * 3))
# acorde final que queda sonando
t = tt(1.5)
for m in chords[0][0] + [65, 69, 72]:
    add(mix['pad'], END, .04 * np.sin(2 * np.pi * f(m) * t) * np.exp(-t * 2.2))

# reverb simple (respuesta al impulso de ruido que decae)
ir_t = tt(1.8); ir = rng.standard_normal(len(ir_t)) * np.exp(-ir_t * 3.2); ir = lp(ir, 6000); ir /= np.sqrt((ir ** 2).sum())
wet = fftconvolve(mix['pluck'] + .5 * mix['pad'] + mix['fx'] + .3 * mix['drums'], ir)[:N] * .35
dry = mix['pad'] + mix['pluck'] + mix['bass'] + mix['drums'] + mix['fx']
# estéreo: leve ensanchamiento con retardo en el canal derecho
L = dry + wet; Rr = dry + np.roll(wet, int(.013 * SR))
out = np.stack([L, Rr], 1)
out = np.tanh(out * 1.2) / np.tanh(1.2)
out /= np.abs(out).max() / .89
fade = np.ones(N); fi = int(.05 * SR); fade[:fi] = np.linspace(0, 1, fi)
fo = int(1.2 * SR); fade[-fo:] = np.linspace(1, 0, fo) ** 1.5
out *= fade[:, None]
with wave.open('musica.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((out * 32767).astype('<i2').tobytes())
print('musica.wav', DUR, 's')
