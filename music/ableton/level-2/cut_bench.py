#!/usr/bin/env python3
"""Cut the instrument bench's frozen tracks into the clips its page plays.

    python3 music/ableton/level-2/cut_bench.py [folder of the bench's frozen files] [where the clips go]

The bench (make_bench_set.py) is one phrase of the song, the canyon's synth lead, on many sounds.
Freeze its set in Live first. This makes, in exports/bench (not in git):
  s-<id>-hi.mp3, -lo.mp3, -edit.mp3
                                 each sound playing the phrase as written, an octave down, and as Drew and
                                 Aidan changed it in Live (mono)
  context-band.mp3               the rest of the band for the bars around the phrase, as the game plays it
  context-lead.mp3               the lead guitar for those bars (it rests while the synth has the tune)
  bench.json                     what the page needs to know

The band and the guitar are made the way cut_game.py makes the game's files, from round 1's frozen
tracks, so the page plays what the game plays. Every clip is turned to the loudness of the synth lead
that is in the game now, measured over the phrase, so no sound wins by being louder. That is a
measurement: it says nothing about how loud a sound seems, and a short pluck and a held note at the
same number won't seem the same. The page has a level slider for that.

Also measured, for the page to show: how long each sound takes to speak (to half of its first
note's loudest point). A late one will sound behind the amber.
"""
import array
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[1:]
sys.path.insert(0, HERE)
import cut_game as game  # noqa: E402  (it empties sys.argv for cut_stems, which is why ARGS is read first)
from cut_stems import measure, run  # noqa: E402

SRC = ARGS[0] if ARGS else f'{HERE}/Level 2 Song Project/Samples/Processed/Freeze'
OUT = ARGS[1] if len(ARGS) > 1 else f'{HERE}/exports/bench'
BENCH = json.load(open(f'{HERE}/bench.json'))
SONG = game.SONG
SR = 44100
BEAT = 60 / BENCH['tempo']
PHRASE = BENCH['bars'] * 4 * BEAT          # seconds
RING = 8 * BEAT                            # how much of what rings on after the phrase is kept
MEASURED = PHRASE + 1.0                    # the stretch loudness is measured over (the game's file runs a second past the phrase)
AROUND = 4                                 # bars of the song kept on each side of the phrase
CEILING = -1.0                             # no clip's highest sample goes over this, in dBFS
SLOW = 35                                  # a first note that takes longer than this many ms to speak is marked on the page

KIND = {'Drift': 'Synth', 'OriginalSimpler': 'Sampled'}
SAID = {'Reverb': 'reverb', 'Hybrid': 'reverb', 'Delay': 'echo', 'Saturator': 'grit', 'Chorus2': 'chorus', 'Chorus': 'chorus', 'PhaserNew': 'phaser', 'DrumBuss': 'crunch',
        'Redux2': 'lo-fi crush', 'Overdrive': 'overdrive', 'AutoFilter': 'a moving filter', 'AutoPan': 'tremolo', 'Erosion': 'fizz', 'GrainDelay': 'grain echo', 'Shifter': 'a pitch shifter'}


def frozen(track):
    import glob
    found = sorted(glob.glob(f'{SRC}/Freeze {glob.escape(track)} [[]*.wav'), key=os.path.getmtime)
    assert found, f'no frozen file for the track "{track}" in {SRC}'
    return found[-1]


def cut(path, start, out, gain=0.0, length=MEASURED, mp3=False):
    """A stretch of a frozen track, its two channels halved and added (as the game's synth file is made)."""
    chain = f'atrim=start={start:.5f}:duration={length:.5f},asetpts=PTS-STARTPTS,aresample={SR},pan=mono|c0=0.5*c0+0.5*c1,volume={gain:.2f}dB'
    if mp3:
        chain += f',afade=t=in:d=0.004,afade=t=out:st={length - 0.4:.4f}:d=0.4'
    codec = ['-c:a', 'libmp3lame', '-b:a', '96k'] if mp3 else ['-c:a', 'pcm_f32le']
    r = run(['-i', path, '-af', chain] + codec + [out])
    assert r.returncode == 0, r.stderr[-800:]


def onset_ms(wav):
    """Milliseconds from the top of a file to half of the first note's loudest point."""
    raw = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', wav, '-t', f'{BEAT / 2:.4f}', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    x = array.array('f')
    x.frombytes(raw[:len(raw) // 4 * 4])
    step = SR // 1000
    env = [max(abs(v) for v in x[i:i + step]) for i in range(0, len(x) - step, step)]
    top = max(env) if env else 0
    return next((k for k, v in enumerate(env) if v >= 0.5 * top), 0) if top > 0 else None


def about(devices):
    fx = []
    for d in devices[1:]:
        if SAID.get(d) and SAID[d] not in fx:
            fx.append(SAID[d])
    kind = KIND.get(devices[0], devices[0])
    return kind + (', with ' + ' and '.join([', '.join(fx[:-1]), fx[-1]] if len(fx) > 1 else fx) if fx else '')


def context(work):
    """The band and the guitar around the phrase, at the game's own levels (see cut_game.main)."""
    gain = lambda name, more=0.0: f'volume={game.FADER[name] + more:.2f}dB'  # noqa: E731
    fx = f'{work}/fx.wav'
    game.make_weather.write_wav(fx, game.make_weather.render(SONG, SONG['parts']['wind'], SONG['parts']['riser'], 0, game.LENGTH))
    game.mix([(game.freeze_file(n), gain(n)) for n in game.BAND] + [(fx, gain('Synth: wind and risers'))], f'{work}/band.wav', 2)
    game.mix([(game.freeze_file(n), gain(n, game.LEAD_UP)) for n in ('Lead guitar: 5150 Fuzz', 'Twin guitar: 5150 Fuzz')], f'{work}/lead.wav', 2)
    game.patch_lead(f'{work}/lead.wav')
    first = BENCH['startBeat'] - AROUND * 4
    start, length = game.seconds(first), (BENCH['bars'] + 2 * AROUND) * 4 * BEAT
    for name, rate in (('band', '160k'), ('lead', '128k')):
        r = run(['-i', f'{work}/{name}.wav', '-af', f'atrim=start={start:.5f}:duration={length + 0.5:.5f},asetpts=PTS-STARTPTS,afade=t=out:st={length:.4f}:d=0.5',
                 '-c:a', 'libmp3lame', '-b:a', rate, f'{OUT}/context-{name}.mp3'])
        assert r.returncode == 0, r.stderr[-800:]
    # the synth lead as the game has it: the level every sound here is matched to
    ref = f'{work}/ref.wav'
    cut(game.freeze_file('Synth: lead (canyon)'), game.seconds(BENCH['startBeat']), ref, game.FADER['Synth: lead (canyon)'])
    return dict(band='context-band.mp3', lead='context-lead.mp3', firstBar=first // 4 + 1, bars=BENCH['bars'] + 2 * AROUND, seconds=round(length, 4)), measure(ref)[0]


def main():
    os.makedirs(OUT, exist_ok=True)
    work = f'{OUT}/work'
    os.makedirs(work, exist_ok=True)
    around, target = context(work)
    print(f'the synth lead in the game: {target:.1f} LUFS over the phrase. Every clip is turned to that.')
    sounds, quiet = [], []
    for s in BENCH['sounds']:
        path = frozen(s['track'])
        entry = dict(id=s['id'], name=s['name'], family=s['family'], about=about(s['devices']) + (', ' + s['extra'] if s.get('extra') else ''), preset=s['preset'], track=s['track'])
        for key, beat in BENCH['playings'].items():
            at = beat * BEAT
            probe = f'{work}/probe.wav'
            cut(path, at, probe)
            loud, peak = measure(probe)
            if loud < -60:
                quiet.append(f'{s["name"]} ({key})')
                continue
            gain = min(target - loud, CEILING - peak)
            file = f's-{s["id"]}-{key}.mp3'
            cut(path, at, f'{OUT}/{file}', gain, PHRASE + RING, mp3=True)
            entry[key] = dict(file=file, gain=round(gain, 2), held=round(target - loud - gain, 1), onset=onset_ms(probe))
        if 'hi' in entry:
            sounds.append(entry)
            print(f'{s["name"]:28s} {entry["about"][:44]:44s} gain ' + ' / '.join(f'{entry[k]["gain"]:+5.1f}' if k in entry else '  -  ' for k in BENCH['playings'])
                  + ' dB   speaks in ' + ' / '.join(str(entry[k]['onset']) if k in entry else '-' for k in BENCH['playings']) + ' ms')
    json.dump(dict(song=BENCH['song'], tempo=BENCH['tempo'], beat=round(BEAT, 6), phraseBar=BENCH['startBeat'] // 4 + 1, phraseBars=BENCH['bars'], phraseSeconds=round(PHRASE, 4),
                   target=round(target, 1), slow=SLOW, context=around, sounds=sounds), open(f'{OUT}/bench.json', 'w'), indent=1)
    shutil.rmtree(work)
    size = sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT))
    print(f'{len(sounds)} sounds, {size / 1e6:.1f} MB, in {OUT}')
    if quiet:
        print('SILENT, left out (the sound did not load in Live, or has nothing up there): ' + ', '.join(quiet))


if __name__ == '__main__':
    main()
