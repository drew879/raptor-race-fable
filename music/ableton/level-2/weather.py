"""The song's wind and risers: noise through a band-pass filter that sweeps, as the song page makes them.

Used by cut_stems.py (one file for the whole song, mixed into the synth stem) and by make_edit_set.py
(one file for each stretch of wind and each riser, which go into the editing set as audio clips).
"""
import array
import math
import random
import struct

SR = 44100


def beat_seconds(song, beat):
    bars = song['barSeconds']
    bar = min(int(beat // 4), len(bars) - 2)
    return bars[bar] + (beat - bar * 4) * (bars[bar + 1] - bars[bar]) / 4


def wind_span(song, w):
    """A gust starts on its beat and lasts a fifth longer than written, so each runs into the next."""
    t0 = beat_seconds(song, w['at'])
    return t0, (beat_seconds(song, w['at'] + w['len']) - t0) * 1.2


def riser_span(song, r):
    t0 = beat_seconds(song, r['at'])
    return t0, beat_seconds(song, r['at'] + r['len']) - t0


def render(song, winds, risers, start, length, seed=2):
    """`length` seconds of sound from `start` seconds into the song, as 32-bit floats."""
    n = int(length * SR)
    out = array.array('f', bytes(4 * n))
    rnd = random.Random(seed)

    def sweep(t0, dur, level, freq, gain, q):
        low = band = 0.0
        first = int((t0 - start) * SR)
        for i in range(min(int(dur * SR), n - first)):
            u = i / (dur * SR)
            f = 2 * math.sin(math.pi * min(freq(u), 9000) / SR)
            x = rnd.uniform(-1, 1)
            low += f * band
            band += f * (x - low - band / q)
            if first + i >= 0:
                out[first + i] += band * gain(u) * level

    for w in winds:    # 420 Hz up to 980 and back to 480, swelling and dying away
        t0, dur = wind_span(song, w)
        sweep(t0, dur, w['v'], lambda u: 420 + 560 * u / 0.46 if u < 0.46 else 980 - 500 * (u - 0.46) / 0.54, lambda u: u / 0.42 if u < 0.42 else (1 - u) / 0.58, 0.9)
    for r in risers:   # 300 Hz up to 7 kHz, growing all the way
        t0, dur = riser_span(song, r)
        sweep(t0, dur, r['v'], lambda u: 300 * (7000 / 300) ** u, lambda u: u if u < 0.99 else (1 - u) * 100, 2.5)
    return out


def write_wav(path, samples):
    data = samples.tobytes()
    with open(path, 'wb') as fh:
        fh.write(b'RIFF' + struct.pack('<I', 36 + len(data)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 3, 1, SR, SR * 4, 4, 32) + b'data' + struct.pack('<I', len(data)) + data)
