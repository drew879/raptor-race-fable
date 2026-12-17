#!/usr/bin/env python3
"""Cut the level 2 song into the files the game plays, from Live's frozen tracks and Drew's picks.

    python3 music/ableton/level-2/cut_game.py

Three files in public/music/gobi, all starting at the top of the song:
  band.m4a   everything that plays whatever the player does: rhythm guitar, bass, drums, the acid
             line, the pulse, the drone, the wind and the risers (stereo)
  lead.m4a   the lead guitar with its twin, dives and squeals (stereo). The game lets it through
             note by note, as the amber is collected.
  synth.m4a  the canyon's synth lead, four bars of it (mono). Let through the same way.
and song.json: how long they are, and where in the song the synth's file starts.

The frozen tracks are round 1's ("Level 2 Song Project"), at the faders in mix.json, with the lead
at Drew's 110% and hushed in the stalk as the song page has it. Needs ffmpeg and afconvert.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.argv = sys.argv[:1]
import weather as make_weather  # noqa: E402
from cut_stems import SONG, freeze_file, measure, run  # noqa: E402

ROOT = os.path.abspath(f'{HERE}/../../..')
OUT = f'{ROOT}/public/music/gobi'
FADER = json.load(open(f'{HERE}/mix.json'))
SR = 44100
TAIL = 3.2     # the pounce rings out
LENGTH = round(SONG['seconds'] + TAIL, 3)
LEAD_UP = 0.83  # Drew's 110%, in dB
HUSH = 0.4      # the lead in the stalk, as on the song page

BAND = ['Rhythm guitar: 5150 Heavy Rhythm', 'Bass: Electric Bass Soft'] + [f'Rock kit: {p}' for p in ('kick', 'snare', 'hat', 'openHat', 'tom', 'crash')] + ['Synth: acid line', 'Synth: pulse', 'Synth: drone (stalk)']


def seconds(beat):
    """Beats from the top of the song to seconds."""
    bar = min(SONG['bars'] - 1, int(beat // 4))
    a, b = SONG['barSeconds'][bar], SONG['barSeconds'][bar + 1]
    return a + (beat - bar * 4) / 4 * (b - a)


def mix(inputs, out, channels, start=0.0, length=LENGTH):
    args, graph = [], ''
    for k, (path, effect) in enumerate(inputs):
        args += ['-i', path]
        graph += f'[{k}:a]aresample={SR},aformat=channel_layouts=stereo,{effect},apad[a{k}];'
    graph += ''.join(f'[a{k}]' for k in range(len(inputs))) + f'amix=inputs={len(inputs)}:normalize=0,atrim=start={start:.4f}:duration={length:.4f},asetpts=PTS-STARTPTS'
    if channels == 1:   # (the two channels halved and added, so a sound in the middle keeps its level)
        graph += ',pan=mono|c0=0.5*c0+0.5*c1'
    r = run(args + ['-filter_complex', graph + '[o]', '-map', '[o]', '-c:a', 'pcm_s24le', out])
    assert r.returncode == 0, r.stderr[-900:]


def encode(wav, name, rate):
    out = f'{OUT}/{name}.m4a'
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', str(rate), '-q', '127', wav, out], check=True)
    loud, peak = measure(out)
    print(f'{name:6s} {loud:6.1f} LUFS  peak {peak:5.1f} dBFS  {os.path.getsize(out) // 1024:5d} KB')


def main():
    os.makedirs(OUT, exist_ok=True)
    work = f'{HERE}/exports/game'
    os.makedirs(work, exist_ok=True)
    fx = f'{work}/fx.wav'
    make_weather.write_wav(fx, make_weather.render(SONG, SONG['parts']['wind'], SONG['parts']['riser'], 0, LENGTH))
    gain = lambda name, more=0.0: f'volume={FADER[name] + more:.2f}dB'  # noqa: E731
    mix([(freeze_file(n), gain(n)) for n in BAND] + [(fx, gain('Synth: wind and risers'))], f'{work}/band.wav', 2)
    stalk = seconds(SONG['sections'][1]['at']) - 0.01
    hush = f",volume='if(lt(t,{stalk:.4f}),{HUSH},1)':eval=frame"
    mix([(freeze_file(n), gain(n, LEAD_UP) + hush) for n in ('Lead guitar: 5150 Fuzz', 'Twin guitar: 5150 Fuzz')], f'{work}/lead.wav', 2)
    notes = SONG['parts']['synthLead']
    start = seconds(notes[0]['at']) - 0.25
    length = seconds(notes[-1]['at'] + notes[-1]['len']) + 1.0 - start
    mix([(freeze_file('Synth: lead (canyon)'), gain('Synth: lead (canyon)'))], f'{work}/synth.wav', 1, start, length)
    encode(f'{work}/band.wav', 'band', 160000)
    encode(f'{work}/lead.wav', 'lead', 144000)
    encode(f'{work}/synth.wav', 'synth', 80000)
    json.dump({'script': SONG['script'], 'seconds': LENGTH, 'synthAt': round(start, 4), 'synthSeconds': round(length, 4)}, open(f'{OUT}/song.json', 'w'))
    for f in os.listdir(work):
        os.remove(f'{work}/{f}')
    os.rmdir(work)


if __name__ == '__main__':
    main()
