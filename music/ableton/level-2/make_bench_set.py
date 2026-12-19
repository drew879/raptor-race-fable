#!/usr/bin/env python3
"""Write a Live set that plays one phrase of the level 2 song on many sounds, for the instrument bench page.

    python3 music/ableton/level-2/make_bench_set.py    (song.json -> "Level 2 Song Project/Lead Bench.als", and bench.json)

The phrase is the canyon's synth lead: four bars (37 to 40) where a synth takes the tune from the
guitar, the violet pieces in the game. Drew wants another instrument there and asked for a page where
he and Aidan can try many (2026-12-19). Each sound gets a track, and each track plays the phrase
three times from the top of the set, with a gap after each long enough for an echo to die away: as
written, an octave down, and as Drew and Aidan changed it in Live that afternoon (an octave down,
with the three high notes of the last bar's octave leaps left where they were). Freeze the tracks in Live as for round 1 (make_set.py says how), then cut_bench.py.

The sounds are presets from Live's Core Library, loaded by this script. Only presets built on Drift
or Simpler are used, with effects every edition of Live has: Drew's Live is Standard, which has no
Wavetable, Operator, Meld or Sampler. A rack preset is put on the track as its devices in a row, the
way make_set.py loads the bass. That only works for a rack with one chain (and one chain in any rack
inside it), which is what `flat` checks. What it loses: the rack's macro knobs (the devices keep the
values the knobs had set) and a chain's own fader when it isn't at 0 dB (printed when that happens).

Two tracks are not from the library: the sound the two of them liked in Live, "Orange Sky Keys",
as it stood in their saved editing set, with the Reverb they put after it and without. Those devices
were copied out of the set into devices/orange-sky-*.xml.gz and go onto the track whole, rack and all.

Every fader in this set is all the way down, the Main track's too: it is only for freezing.
"""
import copy
import gzip
import json
import math
import os
import xml.etree.ElementTree as ET

import make_set as ms

HERE = ms.HERE
OUT = f'{ms.PROJECT}/Lead Bench.als'
RACKS = 'Racks/Instrument Racks'
DEVICES = 'Devices/Instruments'

PHRASE = ms.P['synthLead']
START = min(n['at'] for n in PHRASE)                 # beat 144: the top of bar 37
BARS = 4
GAP = 12                                             # beats of quiet after each playing
EVERY = BARS * 4 + GAP
PLAYINGS = [('hi', 0), ('lo', EVERY), ('edit', 2 * EVERY)]   # as written, an octave down, Drew and Aidan's edit: where each starts
END = 3 * EVERY
# Their edit (read from "Level 2 Song Edit.als" as saved on 2026-12-19): every note an octave down but these
# three in bar 40, the tops of the octave leaps, so the leaps are two octaves: E5 E3 E5 E3 D5 in Live's names.
KEPT = [156.5, 157.5, 158.5]
TEMPO = next(t['bpm'] for t in reversed(ms.SONG['tempo']) if t['at'] <= START)

# Devices a rack may hold. The instruments are in every edition of Live; so are the effects, or they
# are in Standard. Left out on purpose: Echo, Hybrid Reverb, Roar, Amp, Cabinet, Pedal, Corpus and the
# Spectral devices (Suite), anything in Max for Live, and Chord and Arpeggiator (they change the notes).
INSTRUMENTS = {'Drift', 'OriginalSimpler'}
EFFECTS = {'Reverb', 'Delay', 'Saturator', 'Chorus2', 'Chorus', 'Limiter', 'Eq8', 'Compressor2', 'StereoGain', 'AutoFilter', 'PhaserNew',
           'ChannelEq', 'Redux2', 'AutoPan', 'Erosion', 'GrainDelay', 'FilterEQ3', 'GlueCompressor', 'MultibandDynamics', 'DrumBuss',
           'Overdrive', 'Shifter', 'MidiVelocity'}

# (family on the page, [(folder under the Core Library, preset names)])
SOUNDS = [
    ('Synth leads', [
        (f'{RACKS}/Synth Lead', ['Ballroom Blues', 'Dense Lead', 'Filtered Sync Lead', 'Freak Bounce Lead', 'Grime Lead', 'Mirror Girl', 'Noise Sweep Lead', 'Superstring Lead']),
        (f'{DEVICES}/Drift/Synth Lead', ['Crunch Arcade', 'Euphoria Lead', 'Game Console', 'Hubus Lead', 'Kentucky Lead', 'Rogue']),
        (f'{DEVICES}/Simpler/Synth Lead', ['Analog Stab Lead', 'Ring Modular Lead', 'Soover Lead']),
    ]),
    ('Synth keys', [
        (f'{RACKS}/Synth Keys', ['Basic Square', 'Bright Square', 'Saw Echo Keys', 'Stars Keys']),
        (f'{DEVICES}/Drift/Synth Keys', ['80s Tape', 'Numan Keystrike', 'Retro Bell Keys']),
    ]),
    ('Brass', [
        (f'{RACKS}/Brass', ['Ac Flugelhorn', 'Analog Sparkle', 'Moody Fanfare', 'Plate Stab', 'Soft Stereo Brass', 'Woozy Brass']),
        (f'{DEVICES}/Drift/Brass', ['Prime Brass', 'Vanguard Brass']),
    ]),
    ('Strings', [
        (f'{RACKS}/Strings', ['Ac Strings Orch', 'Ac Strings Pizz Basic', 'Ac Strings Pizz Oct', 'Razor Strings', 'Evangelis Strings', 'Drama Synth']),
    ]),
    ('Flutes', [
        (f'{RACKS}/Winds', ['Clay Flute', 'Indian Flute', 'Synthetic Flute']),
    ]),
    ('Mallets and bells', [
        (f'{RACKS}/Mallets', ['Marimba Concert', 'Marimba Maple', 'Vibraphone', 'Steel Pan', 'Celeste', 'Basic Mallet', 'Analog Chime', 'Dusty Bells', 'Metropolis Bells']),
        (f'{DEVICES}/Drift/Mallets', ['Synthetic Xylophone', 'Toy Xylophone', 'Hickory Bells']),
    ]),
    ('Plucks', [
        (f'{RACKS}/Plucked', ['Snappy Pluck', 'Perc Pluck', 'Synth Harp', 'Stadium Pluck', 'Thumb Piano Tiny', 'Stab Ibiza']),
        (f'{DEVICES}/Drift/Plucked', ['Zonk Pluck', 'Trinidad Plucks', 'Chirp Pluck']),
    ]),
    ('Guitars and harps', [
        (f'{RACKS}/Guitar', ['Guitar Electric Clean', 'Guitar Electric Muted', 'Guitar Acoustic', 'Dobro', 'Sitar', 'Kanun', 'Harp Concert', 'Lyre Albany']),
    ]),
    ('Pianos and organs', [
        (f'{RACKS}/Piano & Keys', ['Ac Piano Upright', 'Clav Anvil', 'Harpsichord', 'Music Box', 'E-Piano Roads', 'E-Piano Rhodish', 'Organ Analog', 'Organ LoFi']),
        (f'{DEVICES}/Drift/Piano & Keys', ['Transistor Reeds', 'Synth Piano']),
    ]),
]


def flat(path):
    """A preset's devices in a row, ready for a track: one device for an .adv, a rack's chain for an .adg."""
    root = ms.preset(path)
    notes = []
    if path.endswith('.adv'):
        found = [copy.deepcopy(list(root)[0])]
    else:
        found = []

        def chain(group):
            branches = list(group.find('BranchPresets'))
            assert len(branches) == 1, f'{path}: a rack with {len(branches)} chains'
            for holder in branches[0].find('DevicePresets'):
                if holder.tag == 'GroupDevicePreset':
                    chain(holder)
                else:
                    found.extend(copy.deepcopy(d) for d in holder.find('Device'))
            fader = float(branches[0].find('MixerPreset//Volume/Manual').get('Value'))
            if abs(fader - 1) > 0.01:
                notes.append(f'a chain fader at {20 * math.log10(fader):+.1f} dB is left out')

        chain(root.find('GroupDevicePreset'))
    tags = [d.tag for d in found]
    assert sum(t in INSTRUMENTS for t in tags) == 1 and all(t in INSTRUMENTS | EFFECTS for t in tags), f'{path}: {tags}'
    for k, device in enumerate(found):
        device.set('Id', str(k))
        for parent in device.iter():
            for child in list(parent):
                if child.tag == 'KeyMidi':   # (what tied a knob to a rack's macro controls means nothing outside the rack)
                    parent.remove(child)
    return found, tags, notes


NOW = ('In the game now', 'Drift synth lead')   # what plays the phrase today (make_set.py's SYNTH_LEAD), for comparison
THEIRS = 'From your Live session'


def captured(*names):
    """Devices copied out of a set Live saved (devices/<name>.xml.gz), as they were."""
    return [ET.fromstring(gzip.open(f'{ms.DEVICES}/{n}.xml.gz', 'rb').read()) for n in names]


def phrase_notes():
    out = []
    for key, at in PLAYINGS:
        for n in PHRASE:
            down = 0 if key == 'hi' or (key == 'edit' and n['at'] in KEPT) else 12
            out.append((n['at'] - START + at, n['len'], n['midi'] - down, ms.vel(n['v'], 30, 80)))
    return out


def main():
    sounds = [dict(id='orange-sky-keys-your-reverb', name='Orange Sky Keys, your reverb', family=THEIRS, preset=None, track='Bench 00 Orange Sky Keys reverb', own=['orange-sky-keys', 'orange-sky-reverb'], extra='plus the reverb you added in Live'),
              dict(id='orange-sky-keys', name='Orange Sky Keys', family=THEIRS, preset=None, track='Bench 01 Orange Sky Keys', own=['orange-sky-keys']),
              dict(id='now', name=NOW[1], family=NOW[0], preset=None, track='Bench 02 Now')]
    for family, groups in SOUNDS:
        for folder, names in groups:
            for name in names:
                path = f'{folder}/{name}.{"adg" if folder.startswith(RACKS) else "adv"}'
                assert os.path.exists(f'{ms.CORE}/{path}'), path
                sounds.append(dict(id=ms.slug(name), name=name, family=family, preset=path, track=f'Bench {len(sounds):02d} {name}'))
    assert len({s['id'] for s in sounds}) == len(sounds)

    notes = phrase_notes()
    entries = []
    for s in sounds:
        if s['preset']:
            made, tags, said = flat(s['preset'])
        elif s.get('own'):
            made, said = captured(*s['own']), []
            tags = ['Drift', 'Eq8', 'DrumBuss', 'PhaserNew', 'Hybrid']   # (what is in the rack, for the page's line about it)
        else:
            made, tags, said = ms.sound_devices(ms.SYNTH_LEAD, []), ['Drift'], []
        s['devices'] = tags
        for line in said:
            print(f'{s["name"]}: {line}')
        entries.append((s['track'], made, notes))
    size = write_set(OUT, entries, END)
    json.dump(dict(song=ms.SONG['script'], part='synthLead', startBeat=START, bars=BARS, tempo=TEMPO, playings=dict(PLAYINGS), kept=KEPT, end=END, sounds=sounds),
              open(f'{HERE}/bench.json', 'w'), indent=1)
    print(f'{OUT}\n{len(sounds)} tracks at {TEMPO} bpm, {END} beats each ({END * 60 / TEMPO:.1f} s), {size // 1024} KB of XML')


def write_set(out, entries, end):
    """A set for freezing: a track for each (name, devices, notes), a clip `end` beats long from the top, every fader down."""
    root = ET.fromstring(gzip.open(ms.TEMPLATE, 'rb').read())
    live = root.find('LiveSet')
    holder = live.find('Tracks')
    template_track = holder.find('MidiTrack')
    template_clip = copy.deepcopy(next(template_track.iter('MidiClip')))
    holder.remove(template_track)
    slot_value = template_track.find('DeviceChain/MainSequencer/ClipSlotList/ClipSlot/ClipSlot/Value')
    for child in list(slot_value):
        slot_value.remove(child)
    devices = template_track.find('DeviceChain/DeviceChain/Devices')
    for child in list(devices):
        devices.remove(child)

    next_pointee = max(int(e.get('Id')) for e in live.iter() if e.get('Id') and ms.is_pointee(e.tag)) + 100
    for index, (name, made, notes) in enumerate(entries):
        track = copy.deepcopy(template_track)
        track.set('Id', str(index + 20))
        track.find('Name/EffectiveName').set('Value', name)
        track.find('Name/UserName').set('Value', name)
        track.find('Color').set('Value', str(20 + index % 6))
        holder_devices = track.find('DeviceChain/DeviceChain/Devices')
        for k, device in enumerate(made):
            device.set('Id', str(k))
            holder_devices.append(device)
        clip = ms.make_clip(template_clip, name, end, notes, 26)
        track.find('DeviceChain/MainSequencer/ClipTimeable/ArrangerAutomation/Events').append(clip)
        for el in track.iter():   # every automatable thing in a set has a number of its own
            if el.get('Id') and ms.is_pointee(el.tag):
                el.set('Id', str(next_pointee))
                next_pointee += 1
        holder.append(track)
    live.find('NextPointeeId').set('Value', str(next_pointee + 1))

    main_track = live.find('MainTrack')
    main_track.find('.//Tempo/Manual').set('Value', str(TEMPO))
    for events in main_track.iter('Events'):
        for e in events:
            if e.tag == 'FloatEvent' and e.get('Value') == '111':
                e.set('Value', str(TEMPO))
    for mixer in [t.find('DeviceChain/Mixer') for t in holder] + [main_track.find('DeviceChain/Mixer')]:
        mixer.find('Volume/Manual').set('Value', '0.0003162277571')
    transport = live.find('Transport')
    transport.find('LoopOn').set('Value', 'false')
    transport.find('LoopStart').set('Value', '0')
    transport.find('LoopLength').set('Value', str(end))

    xml = b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding='utf-8')
    with gzip.open(out, 'wb') as fh:
        fh.write(xml)
    return len(xml)


if __name__ == '__main__':
    main()
