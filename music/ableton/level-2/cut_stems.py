#!/usr/bin/env python3
"""Turn Live's rendered tracks into the stems the options page plays.

    python3 music/ableton/level-2/cut_stems.py [folder of Live's files] [where the stems go]

Live's files are its Freeze files: in Live, select every track (Edit, Select All with a track's
title selected) and choose Edit, Freeze Tracks. That renders each track on its own, without a Save
panel and without playing anything, into "Level 2 Song Project/Samples/Processed/Freeze". A frozen
file is the track before its fader, so the balance is made here, not in Live.

What comes out, in exports/stems/ (not in git): one file for each option of each part, all the same
length and starting together, plus stems.json for the page.
  lead     the lead guitar and its twin, one stem for each tone
  rhythm   one stem for each tone
  bass     one stem each
  drums    one stem for each kit, its hits balanced against each other first
  synth    the acid line, the pulse, the synth lead, the drone, and the wind and risers (which are
           made here from noise, as the page makes them: Live has no part in those yet)

Needs ffmpeg. Levels are set by measurement, which says nothing about how it sounds.
"""
import array
import glob
import json
import math
import os
import random
import re
import shutil
import struct
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else f'{HERE}/Level 2 Song Project/Samples/Processed/Freeze'
OUT = sys.argv[2] if len(sys.argv) > 2 else f'{HERE}/exports/stems'
TRACKS = json.load(open(f'{HERE}/tracks.json'))
SONG = json.load(open(f'{HERE}/song.json'))
SR = 44100
LENGTH = SONG['seconds'] + 3.2   # the pounce rings out

# How loud each part sits, in LU against the lead guitar. First guesses, made for a phone's speaker:
# the drums as loud as the lead (a mix matched to the page's numbers left level 1's drums inaudible there).
BALANCE = {'lead': 0, 'rhythm': -2.0, 'bass': -1.5, 'drums': 0, 'synth': -3.5}
LEAD_LUFS = -20.0
# inside a kit: each drum's loudest hit, in dB under full scale
KIT = {'kick': -4, 'snare': -5, 'hat': -17, 'openHat': -15, 'tom': -8, 'crash': -12}
# inside the synth stem, in LU against the acid line
SYNTH = {'acid': 0, 'pulse': 0, 'synthLead': 4, 'drone': -6, 'fx': -5}
STEREO = {'lead', 'rhythm'}


def run(args, **kw):
    return subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-y'] + args, capture_output=True, text=True, **kw)


def freeze_file(name):
    found = sorted(glob.glob(f'{SRC}/Freeze {glob.escape(name.replace(":", "_"))} [[]*.wav'), key=os.path.getmtime)
    assert found, f'no frozen file for the track "{name}" in {SRC}'
    return found[-1]


def measure(path):
    """Integrated loudness (LUFS) and the highest sample (dBFS) of a file."""
    err = run(['-i', path, '-af', 'ebur128=peak=sample', '-f', 'null', '-']).stderr
    tail = err[err.rfind('Summary:'):]
    loud = float(re.search(r'I:\s+(-?[\d.]+) LUFS', tail).group(1))
    peak = float(re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', tail).group(1).replace('-inf', '-120'))
    return loud, peak


def mix(inputs, out, channels):
    """Add files together, each with its own gain in dB, into one 32-bit float file of the song's length."""
    args, parts = [], []
    for k, (path, gain) in enumerate(inputs):
        args += ['-i', path]
        parts.append(f'[{k}:a]aresample={SR},volume={gain:.2f}dB,apad[a{k}]')
    graph = ';'.join(parts) + ';' + ''.join(f'[a{k}]' for k in range(len(inputs))) + f'amix=inputs={len(inputs)}:normalize=0,atrim=duration={LENGTH:.3f}[o]'
    r = run(args + ['-filter_complex', graph, '-map', '[o]', '-ac', str(channels), '-c:a', 'pcm_f32le', out])
    assert r.returncode == 0, r.stderr[-800:]


def beat_seconds(beat):
    bars = SONG['barSeconds']
    bar = min(int(beat // 4), len(bars) - 2)
    return bars[bar] + (beat - bar * 4) * (bars[bar + 1] - bars[bar]) / 4


def weather(path):
    """The stalk's and the storm's wind and the three risers: noise through a band-pass filter that sweeps."""
    n = int(LENGTH * SR)
    out = array.array('f', bytes(4 * n))
    rnd = random.Random(2)

    def sweep(t0, dur, level, freq, gain, q):
        low = band = 0.0
        start = int(t0 * SR)
        for i in range(min(int(dur * SR), n - start)):
            u = i / (dur * SR)
            f = 2 * math.sin(math.pi * min(freq(u), 9000) / SR)
            x = rnd.uniform(-1, 1)
            low += f * band
            band += f * (x - low - band / q)
            out[start + i] += band * gain(u) * level

    for w in SONG['parts']['wind']:   # 420 Hz up to 980 and back to 480, swelling and dying away
        t0, dur = beat_seconds(w['at']), (beat_seconds(w['at'] + w['len']) - beat_seconds(w['at'])) * 1.2
        sweep(t0, dur, w['v'], lambda u: 420 + 560 * u / 0.46 if u < 0.46 else 980 - 500 * (u - 0.46) / 0.54, lambda u: u / 0.42 if u < 0.42 else (1 - u) / 0.58, 0.9)
    for r in SONG['parts']['riser']:  # 300 Hz up to 7 kHz, growing all the way
        t0, dur = beat_seconds(r['at']), beat_seconds(r['at'] + r['len']) - beat_seconds(r['at'])
        sweep(t0, dur, r['v'], lambda u: 300 * (7000 / 300) ** u, lambda u: u if u < 0.99 else (1 - u) * 100, 2.5)
    with open(path, 'wb') as fh:
        data = out.tobytes()
        fh.write(b'RIFF' + struct.pack('<I', 36 + len(data)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 3, 1, SR, SR * 4, 4, 32) + b'data' + struct.pack('<I', len(data)) + data)


def main():
    os.makedirs(OUT, exist_ok=True)
    work = f'{OUT}/work'
    os.makedirs(work, exist_ok=True)
    by = {}
    for t in TRACKS['tracks']:
        by.setdefault(t['part'], {}).setdefault(t['option'], []).append(t)
    raw = {}   # part -> option -> an unbalanced stem
    inside = {}   # track name -> (part, option, its gain inside that stem, in dB)

    for part in ('lead', 'rhythm', 'bass'):
        for option, ts in by[part].items():
            inputs = [(freeze_file(t['name']), 0) for t in ts]
            inside.update({t['name']: (part, option, 0) for t in ts})
            if part == 'lead':   # the twin guitar of the same tone, a little under the lead
                inputs += [(freeze_file(t['name']), -1.0) for t in by['twin'][option]]
                inside.update({t['name']: (part, option, -1.0) for t in by['twin'][option]})
            path = f'{work}/{part}-{option}.wav'
            mix(inputs, path, 2 if part in STEREO else 1)
            raw.setdefault(part, {})[option] = path

    for kit, ts in by['drums'].items():
        inputs = []
        for t in ts:
            f = freeze_file(t['name'])
            inputs.append((f, KIT[t['piece']] - measure(f)[1]))
            inside[t['name']] = ('drums', kit, inputs[-1][1])
        path = f'{work}/drums-{kit}.wav'
        mix(inputs, path, 1)
        raw.setdefault('drums', {})[kit] = path

    weather(f'{work}/fx.wav')
    files = {p: freeze_file(by[p][o][0]['name']) for p in ('acid', 'pulse', 'synthLead', 'drone') for o in by[p]}
    files['fx'] = f'{work}/fx.wav'
    acid = measure(files['acid'])[0]
    synth_gain = {p: (acid + SYNTH[p]) - measure(f)[0] for p, f in files.items()}
    mix([(f, synth_gain[p]) for p, f in files.items()], f'{work}/synth.wav', 1)
    inside.update({by[p][o][0]['name']: ('synth', 'Drift', synth_gain[p]) for p in ('acid', 'pulse', 'synthLead', 'drone') for o in by[p]})
    raw['synth'] = {'Drift': f'{work}/synth.wav'}

    # balance, then one trim for everything so the opening mix clears full scale
    gains, report = {}, []
    for part, options in raw.items():
        for option, path in options.items():
            loud, peak = measure(path)
            gains[(part, option)] = LEAD_LUFS + BALANCE[part] - loud
            report.append((part, option, loud, peak))
    first = {part: next(iter(options)) for part, options in raw.items()}
    mix([(raw[p][o], gains[(p, o)]) for p, o in first.items()], f'{work}/mix.wav', 2)
    loud, peak = measure(f'{work}/mix.wav')
    trim = min(0.0, -3.0 - peak)
    print(f'the opening mix ({", ".join(first.values())}): {loud:.1f} LUFS, peak {peak:.1f} dBFS, so everything is turned by {trim:+.1f} dB')

    # the same balance for Live's own faders: make_set.py reads this, so the set plays as the page does (before the page's compressor)
    json.dump({name: round(g + gains[(part, option)] + trim, 2) for name, (part, option, g) in inside.items()}, open(f'{HERE}/mix.json', 'w'), indent=1)

    stems = []
    for part, options in raw.items():
        for option, path in options.items():
            name = re.sub(r'[^a-z0-9]+', '-', f'{part}-{option}'.lower()).strip('-') + '.mp3'   # (MP3, not AAC in .m4a: an Artifact page's .m4a files can't be shared outside the account)
            stereo = part in STEREO
            g = gains[(part, option)] + trim
            r = run(['-i', path, '-af', f'volume={g:.2f}dB', '-ac', '2' if stereo else '1', '-c:a', 'libmp3lame', '-b:a', '160k' if stereo else '96k', f'{OUT}/{name}'])
            assert r.returncode == 0, r.stderr[-800:]
            loud, peak = measure(f'{OUT}/{name}')
            stems.append(dict(part=part, option=option, file=name, lufs=round(loud, 1), peak=round(peak, 1), kb=os.path.getsize(f'{OUT}/{name}') // 1024))
            print(f'{part:7s} {option:20s} {name:36s} {loud:6.1f} LUFS  peak {peak:5.1f} dBFS  {stems[-1]["kb"]} KB')
    json.dump(dict(song=SONG['script'], seconds=round(LENGTH, 3), songSeconds=SONG['seconds'], barSeconds=SONG['barSeconds'],
                   sections=SONG['sections'], tempo=SONG['tempo'], stems=stems), open(f'{OUT}/stems.json', 'w'), indent=1)
    shutil.rmtree(work)   # (the unpacked mixes: about 350 MB)
    print(f'{len(stems)} stems, {sum(s["kb"] for s in stems) / 1024:.1f} MB, in {OUT}')


if __name__ == '__main__':
    main()
