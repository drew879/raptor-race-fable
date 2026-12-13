#!/usr/bin/env python3
"""Turn the editing set's frozen tracks into the five stems the options page plays, at the set's own faders.

    python3 music/ableton/level-2/cut_edit.py [the set] [folder of Live's frozen files] [where the stems go]

cut_stems.py balances round 1's options by measurement. This one makes no balance of its own: the set
is Drew's, so each track goes in at its fader times its group's fader, and a track or group that is
switched off stays out. In Live: select a track's title, Edit, Select All, then Edit, Freeze Tracks.
That writes each track, with its instrument and effects and before its fader, into the project's
"Samples/Processed/Freeze".

What it can't see: effects on a group or on the Main track (a frozen file is one track alone), pan,
and sends. Times come from song.json, so a tempo changed by hand in Live puts tracks that don't start at
the top of the song in the wrong place. For those, export from Live (File, Export Audio/Video, All Individual Tracks): the group
tracks of that export are these same five stems with everything on them.

Tracks are found by the line in their info text, so renamed tracks are fine. A track added by hand in
a group goes into that group's stem; one outside the groups is left out, and listed.

What comes out, in exports/edit-stems/ (not in git): lead, rhythm, bass, drums and synth as MP3, and
stems.json in the shape the options page reads, with "From Live" as each part's option.
"""
import glob
import gzip
import json
import math
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import weather   # noqa: E402

SET = sys.argv[1] if len(sys.argv) > 1 else f'{HERE}/Level 2 Song Edit Project/Level 2 Song Edit.als'
SRC = sys.argv[2] if len(sys.argv) > 2 else f'{os.path.dirname(SET)}/Samples/Processed/Freeze'
OUT = sys.argv[3] if len(sys.argv) > 3 else f'{HERE}/exports/edit-stems'
SONG = json.load(open(f'{HERE}/song.json'))
SR = 44100
LENGTH = SONG['seconds'] + 3.2   # the pounce rings out
MARK = 'Raptor Race level 2: '
STEREO = {'lead', 'rhythm'}
LONE = {'rhythm': 'rhythm', 'bass': 'bass'}   # the parts that are one track with no group


def run(args):
    return subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-y'] + args, capture_output=True, text=True)


def measure(path):
    err = run(['-i', path, '-af', 'ebur128=peak=sample', '-f', 'null', '-']).stderr
    tail = err[err.rfind('Summary:'):]
    loud = float(re.search(r'I:\s+(-?[\d.]+) LUFS', tail).group(1))
    peak = float(re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', tail).group(1).replace('-inf', '-120'))
    return loud, peak


def fold_gain(path):
    """How much louder a file gets when its two channels are added at 0.707 each (3 dB for a sound in the
    middle, less for a wide one). A mono stem is made that way, and the page plays it at full level from both
    speakers, so each track going into one is turned down by this first: its loudness in the stem is then its
    loudness in Live. cut_stems.py puts the same amount into the faders it hands the set."""
    def rms(first):
        err = run(['-i', path, '-af', first + 'astats=measure_perchannel=0:measure_overall=RMS_level', '-f', 'null', '-']).stderr
        return float(re.findall(r'RMS level dB:\s+(-?[\d.]+)', err)[-1])
    return rms('pan=mono|c0=0.7071068*c0+0.7071068*c1,') - rms('')


def frozen(name):
    found = sorted(glob.glob(f'{SRC}/Freeze {glob.escape(re.sub(r"[:/]", "_", name))} [[]*.wav'), key=os.path.getmtime)
    return found[-1] if found else None


def marker(track):
    found = re.search(re.escape(MARK) + r'([\w:]+)', track.find('Name/Annotation').get('Value'))
    return found.group(1) if found else None


def mix(inputs, out, channels):
    """Add files together, each (path, gain in dB, seconds into the song it starts), into one file of the song's length."""
    args, parts = [], []
    for k, (path, gain, start) in enumerate(inputs):
        args += ['-i', path]
        parts.append(f'[{k}:a]aresample={SR},volume={gain:.2f}dB,adelay={start * 1000:.3f}:all=1,apad[a{k}]')
    # A mono stem is the two channels added at 0.707 each, as cut_stems.py's are (ffmpeg's own fold of floating-point sound).
    last = 'pan=mono|c0=0.7071068*c0+0.7071068*c1' if channels == 1 else 'anull'
    parts = [p.replace('apad[', 'aformat=channel_layouts=stereo,apad[') for p in parts]
    graph = ';'.join(parts) + ';' + ''.join(f'[a{k}]' for k in range(len(inputs))) + f'amix=inputs={len(inputs)}:normalize=0,atrim=duration={LENGTH:.3f},{last}[o]'
    r = run(args + ['-filter_complex', graph, '-map', '[o]', '-c:a', 'libmp3lame', '-b:a', '160k' if channels == 2 else '96k', out])
    assert r.returncode == 0, r.stderr[-800:]


def main():
    live = ET.fromstring(gzip.open(SET, 'rb').read()).find('LiveSet')
    tracks = list(live.find('Tracks'))
    groups = {t.get('Id'): t for t in tracks if t.tag == 'GroupTrack'}

    def volume(t):
        return float(t.find('DeviceChain/Mixer/Volume/Manual').get('Value'))

    def on(t):
        return t.find('DeviceChain/Mixer/Speaker/Manual').get('Value') == 'true'

    stems, left_out = {}, []
    for t in tracks:
        if t.tag in ('GroupTrack', 'ReturnTrack'):
            continue
        name, group = t.find('Name/EffectiveName').get('Value'), groups.get(t.find('TrackGroupId').get('Value'))
        part = (marker(group) or '').replace('group:', '') if group is not None else LONE.get(marker(t))
        if not part:
            left_out.append(f'{name} (not in one of the song\'s groups)')
            continue
        if not on(t) or (group is not None and not on(group)):
            left_out.append(f'{name} (switched off)')
            continue
        level = volume(t) * (volume(group) if group is not None else 1)
        if level < 1e-4:
            left_out.append(f'{name} (its fader is all the way down)')
            continue
        gain = 20 * math.log10(level)
        path = frozen(name)
        clips = [c for c in t.iter() if c.tag in ('MidiClip', 'AudioClip') and c.find('CurrentEnd') is not None and c.get('Time') is not None]
        if path and part not in STEREO:
            gain -= fold_gain(path)
        if path and clips:
            # a frozen file starts where the track's first clip starts, not at the start of the song
            stems.setdefault(part, []).append((path, gain, weather.beat_seconds(SONG, max(0.0, min(float(c.get('Time')) for c in clips))), name))
        elif path:
            stems.setdefault(part, []).append((path, gain, 0.0, name))
        elif t.tag == 'AudioTrack' and not len(t.find('DeviceChain/DeviceChain/Devices')):
            # an audio track with no effects needs no freezing: its clips' own files, where the clips sit.
            # (A mono file plays at full level from both speakers; the fold below would add 3 dB to it.)
            for clip in t.find('DeviceChain/MainSequencer/Sample/ArrangerAutomation/Events'):
                stems.setdefault(part, []).append((clip.find('SampleRef/FileRef/Path').get('Value'), gain - 3.01, weather.beat_seconds(SONG, float(clip.get('Time'))), name))
        else:
            sys.exit(f'no frozen file for the track "{name}" in {SRC}: freeze the tracks in Live first')

    os.makedirs(OUT, exist_ok=True)
    out = []
    for part in ('lead', 'rhythm', 'bass', 'drums', 'synth'):
        if part not in stems:
            print(f'{part}: nothing in the set plays it')
            continue
        path = f'{OUT}/{part}-from-live.mp3'
        mix([(p, g, s) for p, g, s, _ in stems[part]], path, 2 if part in STEREO else 1)
        loud, peak = measure(path)
        out.append(dict(part=part, option='From Live', file=os.path.basename(path), lufs=round(loud, 1), peak=round(peak, 1), kb=os.path.getsize(path) // 1024))
        names = sorted({n for _, _, _, n in stems[part]})
        print(f'{part:7s} {loud:6.1f} LUFS  peak {peak:5.1f} dBFS  {out[-1]["kb"]} KB   from: ' + ', '.join(names))
    for line in left_out:
        print('left out: ' + line)
    json.dump(dict(song=SONG['script'], seconds=round(LENGTH, 3), songSeconds=SONG['seconds'], barSeconds=SONG['barSeconds'],
                   sections=SONG['sections'], tempo=SONG['tempo'], stems=out), open(f'{OUT}/stems.json', 'w'), indent=1)
    print(f'{len(out)} stems in {OUT}')


if __name__ == '__main__':
    main()
