#!/usr/bin/env python3
"""Take the canyon's synth phrase as Drew and Aidan left it in Live, and write a one-track set to render it.

    python3 music/ableton/level-2/make_take_set.py    (the editing set -> synth-edit.json, and "Level 2 Song Project/Synth Take.als")

On 2026-12-19 the two of them changed the phrase by hand in "Level 2 Song Edit.als": other notes,
other velocities, and another instrument (the rack "Orange Sky Keys" with a Reverb after it). The
song page knows none of that, so this reads it out of the set as last saved:

  synth-edit.json   the notes of the `Synth lead (canyon)` track in bars 37 to 40, in beats from the
                    top of the song, with their velocities. make-course.mjs lays the violet pieces
                    by these, and cut_game.py says where the take goes.
  devices/synth-take.xml.gz
                    the devices on that track, as they were (not in git: Ableton's preset)
  Synth Take.als    one track with those devices playing those notes from the top of the set, every
                    fader down. Freeze it in Live (make_set.py says how), then cut_game.py.

Save the editing set in Live first: this reads the file, not what is open.
"""
import copy
import gzip
import json
import os
import time
import xml.etree.ElementTree as ET

import make_bench_set as mb
import make_set as ms

HERE = ms.HERE
EDIT = f'{HERE}/Level 2 Song Edit Project/Level 2 Song Edit.als'
TRACK = 'Synth lead (canyon)'
OUT = f'{ms.PROJECT}/Synth Take.als'
NAME = 'Take synth lead'
RING = 12   # beats of quiet after the phrase, for what rings on


def main():
    root = ET.fromstring(gzip.open(EDIT, 'rb').read())
    track = next(t for t in root.find('LiveSet/Tracks') if t.find('Name/EffectiveName').get('Value') == TRACK)
    first, last = mb.START, mb.START + mb.BARS * 4
    notes = []
    for clip in track.iter('MidiClip'):
        at = float(clip.get('Time')) - float(clip.find('Loop/LoopStart').get('Value'))
        assert not list(clip.find('Envelopes/Envelopes')), 'the clip has envelopes of its own (pitch bend, say): this does not carry them'
        for kt in clip.iter('KeyTrack'):
            pitch = int(kt.find('MidiKey').get('Value'))
            for e in kt.iter('MidiNoteEvent'):
                t = at + float(e.get('Time'))
                if e.get('IsEnabled', 'true') != 'false' and first <= t < last:
                    notes.append(dict(at=round(t, 4), len=round(float(e.get('Duration')), 4), midi=pitch, vel=round(float(e.get('Velocity')))))
    notes.sort(key=lambda n: (n['at'], n['midi']))
    assert notes, f'no notes on "{TRACK}" in bars {first // 4 + 1} to {last // 4}'
    assert not list(track.find('AutomationEnvelopes/Envelopes')), 'the track has automation: this does not carry it'
    devices = [copy.deepcopy(d) for d in track.find('DeviceChain/DeviceChain/Devices')]
    names = [d.find('UserName').get('Value') or d.tag for d in devices]

    holder = ET.Element('Devices')
    holder.extend(copy.deepcopy(d) for d in devices)
    with gzip.open(f'{ms.DEVICES}/synth-take.xml.gz', 'wb') as fh:
        fh.write(ET.tostring(holder, encoding='utf-8'))
    json.dump(dict(why='The canyon\'s synth phrase as Drew and Aidan left it in Live: read from the editing set by make_take_set.py. Beats from the top of the song.',
                   set=os.path.relpath(EDIT, HERE), saved=time.strftime('%Y-%m-%d %H:%M', time.localtime(os.path.getmtime(EDIT))), track=TRACK,
                   startBeat=first, bars=mb.BARS, tempo=mb.TEMPO, ring=RING, take=NAME, devices=names,
                   fader=round(float(track.find('DeviceChain/Mixer/Volume/Manual').get('Value')), 4), notes=notes),
              open(f'{HERE}/synth-edit.json', 'w'), indent=1)

    size = mb.write_set(OUT, [(NAME, devices, [(n['at'] - first, n['len'], n['midi'], n['vel']) for n in notes])], mb.BARS * 4 + RING)
    print(f'{len(notes)} notes from the set saved {time.strftime("%H:%M", time.localtime(os.path.getmtime(EDIT)))}, on {" + ".join(names)}')
    print(f'{OUT}: {size // 1024} KB of XML')


if __name__ == '__main__':
    main()
