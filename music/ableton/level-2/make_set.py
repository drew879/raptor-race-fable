#!/usr/bin/env python3
"""Write the level 2 song as an Ableton Live 12 set, from the notes in song.json.

    node music/ableton/level-2/extract.mjs       (song.html -> song.json)
    python3 music/ableton/level-2/make_set.py    (song.json -> the Live set, and tracks.json)

The set is made again from nothing each time, so anything changed by hand in Live is lost unless it
is carried into this script (or, for the guitar, captured with capture.py). It is built the way
level 1's was (music/ableton/make_set.py): it starts from one of Live's own clip files, copies its
MIDI track once for each part, and puts the notes and the sounds in.

Every part is there once for each sound it can be played with, on a track of its own, so one render
of all the tracks gives every option. tracks.json says which tracks belong to which part and option,
for cut_stems.py.

The sounds:
  guitars   Kontakt 7 playing Shreddage 3.5 Stratus FREE (a sampled Strat with its own amps and
            pedals). Each tone is the plug-in's state as Live saved it, in devices/ (capture.py
            takes them out of a set saved from Live). With no state there yet the plug-in comes up
            empty: that is how the first capture is made.
  bass      "Electric Bass Soft" from Live's Core Library, and Drift as a synth bass
  drums     single hits from three Core Library kits (Acuff's "90s Heavy Rock" set, Tamuz, the 909),
            one hit to a track, each through one of Live's halls
  synths    Drift: the acid line (its filter drawn as automation), the pulse, the lead that takes
            the tune for a phrase in the canyon, and the stalk's drone
"""
import copy
import gzip
import json
import math
import os
import re
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
CORE = '/Applications/Ableton Live 12 Standard.app/Contents/App-Resources/Core Library'
TEMPLATE = f'{CORE}/MIDI Clips/Tonal/Chord Progression/Dramatic Strings A Minor 111 bpm.alc'
PROJECT = f'{HERE}/Level 2 Song Project'
OUT = os.environ.get('L2_OUT', f'{PROJECT}/Level 2 Song.als')
DEVICES = f'{HERE}/devices'
# a VST3 plug-in as Live keeps it in a set: level 1's capture of Splice INSTRUMENT, used as the
# pattern for Kontakt until a set with Kontakt in it has been saved from Live (then devices/kontakt.xml.gz)
VST3_PATTERN = f'{HERE}/../devices/splice-instrument.xml.gz'

SONG = json.load(open(os.environ.get('L2_SONG', f'{HERE}/song.json')))   # (L2_SONG: another song file, for trying an update)
P = SONG['parts']
END = SONG['beats'] + 8   # the pounce rings on for two bars after the last one

# ---------------------------------------------------------------- the notes, part by part
# A note here is (beat, length in beats, pitch, velocity).
LOW_E = 40    # the guitar's lowest string
TOP = 86      # the top of a Strat's neck (the 22nd fret of the high string)


def vel(level, low, span):
    return max(1, min(127, round(low + span * level)))


def guitar_pitch(midi):
    """The tune was written for a synthesized string and goes up to the A two octaves over the top
    line of the staff. A Strat stops a fifth under that, so the guitar plays it an octave down."""
    midi -= 12
    while midi > TOP:
        midi -= 12
    return midi


def lead_notes(which):
    # (velocities stay under 120: from there up Shreddage adds a rake before the note)
    notes = [(n['at'], n['len'], guitar_pitch(n['midi']), vel(n['v'], 70, 53)) for n in P[which]]
    if which == 'lead':
        notes += [(n['at'], n['len'], guitar_pitch(n['midi']), 116) for n in P['dive']]
        notes += [(n['at'], n['len'], guitar_pitch(n['midi']), 118) for n in P['squeal']]
    return notes


def dive_bends():
    """Pitch bend for each dive: held, then all the way down, then back up once the note is over.
    How far that drops is the Strat's own Pitch Bend Range knob."""
    out = []
    for n in P['dive']:
        out += [(n['at'], 0), (n['at'] + n['hold'], 0), (n['at'] + n['len'] - 0.02, -8191), (n['at'] + n['len'] + 0.05, -8191), (n['at'] + n['len'] + 0.06, 0)]
    return out


# Shreddage's keyswitches, with middle C as C3: C0 is note 24 (picked notes that ring), C#0 is 25 (palm mutes)
KS_OPEN, KS_MUTE = 24, 25


def rhythm_notes():
    """Chords ring and chugs are palm-muted, on one guitar, so a keyswitch goes in just ahead of each change.
    Two of the song's chords have roots under the low E string (C and D): those chords go up an octave."""
    groups = {}
    for kind in ('chord', 'mute'):
        for n in P[kind]:
            groups.setdefault((n['at'], kind), []).append(n)
    out, now = [], None
    for (at, kind), notes in sorted(groups.items()):
        lift = 12 if min(n['midi'] for n in notes) < LOW_E else 0
        if kind != now and at >= 0.1:
            out.append((at - 0.06, 0.04, KS_MUTE if kind == 'mute' else KS_OPEN, 100))
            now = kind
        for n in notes:
            out.append((at, n['len'], n['midi'] + lift, vel(n['v'], 60, 90) if kind == 'chord' else vel(n['v'], 36, 80)))
    return out


def plain(which, low=40, span=80, lift=0):
    return [(n['at'], n['len'], n['midi'] + lift, vel(n['v'], low, span)) for n in P[which]]


def hits(which, pitch=60, length=0.2):
    return [(n['at'], n.get('len', length), pitch, vel(n['v'], 40, 70)) for n in P[which]]


def tom_notes():
    # one tom sample, tuned by the note: the page's toms are at 82, 98, 110 and 124 Hz
    return [(n['at'], 0.3, 60 + round(12 * math.log2(n['hz'] / 82)), vel(n['v'], 40, 70)) for n in P['tom']]


def acid_filter():
    """The acid line's filter opens and shuts over four bars, as the page's does: where it stands at each note."""
    return [(n['at'], 500 + 3400 * n['open']) for n in P['acid']]


# ---------------------------------------------------------------- the sounds
def strat(tone):
    return ('kontakt', tone)


DRIFT = 'Devices/Instruments/Drift/Synth Keys/Stereo Saw.adv'
# Drift's codes: oscillator 1 type 4 is a saw and 6 a rectangle; oscillator 2 type 3 is a saw and 4 a
# rectangle; filter source 1 is envelope 2; voice mode 0 is Poly. Detune is in semitones.
DRIFT_BASE = {
    'Oscillator1_Type': 4, 'Oscillator1_Shape': 0, 'Oscillator1_ShapeMod': 0, 'Oscillator1_Transpose': 0,
    'Oscillator2_Type': 3, 'Oscillator2_Detune': 0.18, 'Oscillator2_Transpose': 0,
    'Mixer_OscillatorGain1': 0.5, 'Mixer_OscillatorGain2': 0.5, 'Mixer_NoiseOn': False, 'Mixer_NoiseLevel': 0,
    'Filter_Type': 0, 'Filter_Frequency': 2200, 'Filter_Resonance': 0.1, 'Filter_HiPassFrequency': 10, 'Filter_Tracking': 0,
    'Filter_OscillatorThrough1': True, 'Filter_OscillatorThrough2': True,
    'Filter_ModSource1': 1, 'Filter_ModAmount1': 0.2, 'Filter_ModAmount2': 0,
    'Envelope1_Attack': 0.004, 'Envelope1_Decay': 0.6, 'Envelope1_Sustain': 1, 'Envelope1_Release': 0.03,
    'Envelope2_Attack': 0.001, 'Envelope2_Decay': 0.09, 'Envelope2_Sustain': 0, 'Envelope2_Release': 0.04, 'Global_Envelope2Mode': 0,
    'Lfo_Amount': 0, 'Lfo_ModAmount': 0, 'PitchModulation_Amount1': 0, 'PitchModulation_Amount2': 0,
    'ModulationMatrix_Amount1': 0, 'ModulationMatrix_Amount2': 0, 'ModulationMatrix_Amount3': 0,
    'Global_VolVelMod': 1, 'Global_ResetOscillatorPhase': True, 'Global_VoiceMode': 0, 'Global_PolyVoiceDepth': 0,
    'Global_DriftDepth': 0.03, 'Global_Glide': 0, 'Global_Volume': 0.5,
}


def drift(name, **changes):
    return ('drift', DRIFT, dict(DRIFT_BASE, **changes), name)


# the page's voices, as near as Drift's knobs go; all first guesses until a render is read back
ACID = drift('Acid line', Mixer_OscillatorGain2=0, Filter_Frequency=900, Filter_Resonance=0.78, Filter_ModAmount1=0.3, Envelope2_Decay=0.07)
PULSE = drift('Pulse', Filter_Frequency=600, Filter_Resonance=0.3, Filter_ModAmount1=0.45, Envelope2_Decay=0.09)
SYNTH_BASS = drift('Synth bass', Oscillator2_Type=4, Filter_Frequency=1300, Filter_Resonance=0.15, Filter_ModAmount1=0.25)
SYNTH_LEAD = drift('Synth lead', Oscillator1_Type=6, Oscillator2_Detune=0.14, Filter_Frequency=2300, Filter_Resonance=0.25, Filter_ModAmount1=0.3, Envelope2_Decay=0.14)
DRONE = drift('Drone', Filter_Frequency=420, Filter_ModAmount1=0, Envelope1_Attack=0.08, Envelope1_Release=0.1, Global_ResetOscillatorPhase=False)
BASS_RACK = ('rack', 'Racks/Instrument Racks/Bass/Electric Bass Soft.adg')

KITS = {
    'Rock kit': ('Racks/Drum Racks/Acoustic/Acuff Kit.adg', dict(
        kick='Kick Plastic 90s Heavy Rock.wav', snare='Snare Stick Hit 1.wav', hat='Hihat Closed Stick Hit.wav',
        openHat='Hihat Open Stick Tip Coast.wav', crash='Crash Heavy Rock.wav', tom='Tom 90s Heavy Rock 3.wav')),
    'Tamuz kit': ('Racks/Drum Racks/Acoustic/Tamuz Kit.adg', dict(
        kick='Kick Tamuz 1.wav', snare='Snare Tamuz 1.wav', hat='Hihat Closed Tamuz Tight.wav',
        openHat='Hihat Open Tamuz.wav', crash='Crash Tamuz 1.wav', tom='Tom Tamuz Low.wav')),
    '909': ('Racks/Drum Racks/Drum Machines/909 Core Kit.adg', dict(
        kick='Kick 909 Tune1.wav', snare='Snare 909 Tune10.wav', hat='Hihat Closed 909.aif',
        openHat='Hihat Open 909.aif', crash='Crash 909.aif', tom='Tom 909 Low.aif')),
}

HALL = ('Devices/Audio Effects/Reverb/Hall/Concert Hall.adv', {'MixDirect': 0.14})   # (MixDirect is the Dry/Wet knob)
HALL_LOW = ('Devices/Audio Effects/Reverb/Hall/Concert Hall.adv', {'MixDirect': 0.06})
GRIT = ('Devices/Audio Effects/Saturator/Analog Clip.adv', {'PreDrive': 6, 'PostDrive': -6})
GRIT_HARD = ('Devices/Audio Effects/Saturator/Analog Clip.adv', {'PreDrive': 12, 'PostDrive': -10})

# The Strat's tones: (the name on the page, the snapshot inside Shreddage). The lead's are also the twin guitar's.
LEAD_TONES = [('5150 Fuzz', '5150 Fuzz'), ('Spicy Lead', 'Spicy Lead'), ('Brit Power Lead', 'Brit Power Lead')]
RHYTHM_TONES = [('5150 Heavy Rhythm', '5150 Heavy Rhythm'), ('Modern Hard Rock', 'Modern Hard Rock'), ('Thrash Trash', 'Thrash Trash')]

# Each track: the part it plays, which of that part's options it is, and so on. `piece` names a drum.
tracks = []


def add(part, option, name, color, sound, notes, fx=(), **more):
    tracks.append(dict(part=part, option=option, name=name, color=color, gain=1.0, sound=sound, fx=list(fx), notes=notes, **more))


for label, tone in LEAD_TONES:
    add('lead', label, f'Lead guitar: {label}', 14, strat(tone), lead_notes('lead'), bends=dive_bends())
for label, tone in LEAD_TONES:
    add('twin', label, f'Twin guitar: {label}', 13, strat(tone), lead_notes('twin'))
for label, tone in RHYTHM_TONES:
    add('rhythm', label, f'Rhythm guitar: {label}', 12, strat(tone), rhythm_notes())
add('bass', 'Electric bass', 'Bass: Electric Bass Soft', 3, BASS_RACK, plain('bass', 50, 80))
add('bass', 'Synth bass', 'Bass: Drift synth', 3, SYNTH_BASS, plain('bass', 50, 80), fx=[GRIT])
add('acid', 'Acid line', 'Synth: acid line', 25, ACID, plain('acid', 40, 200), fx=[GRIT_HARD], auto={'Filter_Frequency': acid_filter()})
add('pulse', 'Pulse', 'Synth: pulse', 25, PULSE, plain('pulse', 30, 120), fx=[GRIT])
add('synthLead', 'Synth lead', 'Synth: lead (canyon)', 26, SYNTH_LEAD, plain('synthLead', 30, 80))
add('drone', 'Drone', 'Synth: drone (stalk)', 26, DRONE, plain('drone', 20, 160))
for kit, (rack, files) in KITS.items():
    for piece, notes, fx in [('kick', hits('kick'), [HALL_LOW]), ('snare', hits('snare'), [HALL]), ('hat', hits('hat', length=0.1), [HALL_LOW]),
                             ('openHat', hits('openHat', length=0.4), [HALL_LOW]), ('tom', tom_notes(), [HALL]), ('crash', hits('crash', length=2), [HALL])]:
        add('drums', kit, f'{kit}: {piece}', 4 if kit == 'Rock kit' else 5 if kit == 'Tamuz kit' else 6, ('hit', rack, files[piece]), notes, fx=fx, piece=piece)

# ---------------------------------------------------------------- the set
POINTEES = ('AutomationTarget', 'ModulationTarget', 'Pointee')


def is_pointee(tag):
    return tag in POINTEES or tag.startswith('ControllerTargets.') or tag.endswith('ModulationTarget')


_presets = {}


def preset(path):
    if path not in _presets:
        _presets[path] = ET.fromstring(gzip.open(f'{CORE}/{path}', 'rb').read())
    return _presets[path]


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def kontakt_device(tone):
    """Kontakt 7 as Live keeps it in a set, with the state captured for this tone, if it has been."""
    own = f'{DEVICES}/kontakt.xml.gz'
    if os.path.exists(own):
        device = ET.fromstring(gzip.open(own, 'rb').read())
    else:
        # Not captured yet: Live's record of another VST3 instrument with Kontakt's name and id in place
        # of its own, and nothing for a state. Kontakt's class id is 5653544E-694B-376B-6F6E-74616B742037.
        device = ET.fromstring(gzip.open(VST3_PATTERN, 'rb').read())
        for uid in device.iter('Uid'):
            for k, value in enumerate((0x5653544E, 0x694B376B, 0x6F6E7461, 0x6B742037)):
                uid.find(f'Fields.{k}').set('Value', str(value))
        device.find('.//Vst3PluginInfo/Name').set('Value', 'Kontakt 7')
        device.find('.//BrowserContentPath').set('Value', 'query:Everything#Kontakt%207')
        device.find('.//BranchDeviceId').set('Value', 'device:vst3:instr:5653544e-694b-376b-6f6e-74616b742037')
        params = device.find('ParameterList')
        for child in list(params):
            params.remove(child)
    state = f'{DEVICES}/strat-{slug(tone)}.state'
    holder = device.find('.//ProcessorState')
    if os.path.exists(state):
        data = open(state, 'rb').read().hex().upper()
        holder.text = '\n' + '\n'.join(data[i:i + 80] for i in range(0, len(data), 80)) + '\n'
    else:
        holder.text = None
        missing.add(tone)
    device.find('.//WinPosX').set('Value', '120')
    device.find('.//WinPosY').set('Value', '120')
    return device


missing = set()


def effect(path, settings):
    device = copy.deepcopy(list(preset(path))[0])
    for tag, value in settings.items():
        device.find(f'{tag}/Manual').set('Value', str(value))
    return device


def sound_devices(sound, fx):
    if sound[0] == 'kontakt':
        found = [kontakt_device(sound[1])]
    elif sound[0] == 'drift':
        device = copy.deepcopy(list(preset(sound[1]))[0])
        for tag, value in sound[2].items():
            holder = device.find(tag)
            assert holder is not None, tag
            knob = holder.find('Manual')
            (knob if knob is not None else holder).set('Value', str(value).lower() if isinstance(value, bool) else str(value))
        device.find('UserName').set('Value', sound[3])
        found = [device]
    elif sound[0] == 'rack':
        # a rack preset keeps its chain's devices one after another; the last is the chain's own mixer, which a track has no use for
        found = [copy.deepcopy(d) for holder in preset(sound[1]).iter('AbletonDevicePreset') for d in holder.find('Device')]
        found = [d for d in found if 'BranchMixer' not in d.tag and d.tag != 'Delay']
    else:
        # one pad of a drum rack: the device that plays its sample (a Drum Sampler in the newer kits, a Simpler in the older)
        found = []
        for cell in list(preset(sound[1]).iter('DrumCell')) + list(preset(sound[1]).iter('OriginalSimpler')):
            if any(e.get('Value', '').endswith('/' + sound[2]) for e in cell.iter('Path')):
                found = [copy.deepcopy(cell)]
                break
        assert found, sound
    found += [effect(path, settings) for path, settings in fx]
    for k, device in enumerate(found):
        device.set('Id', str(k))
        for parent in device.iter():
            for child in list(parent):
                if child.tag == 'KeyMidi':   # (what tied a knob to a rack's macro controls means nothing outside the rack)
                    parent.remove(child)
    return found


def events_of(points):
    out = []
    for k, (time, value) in enumerate([(-63072000, points[0][1])] + list(points)):
        out.append(ET.Element('FloatEvent', Id=str(k + 1), Time=f'{time:.6g}' if k else str(time), Value=f'{value:.6g}'))
    return out


def envelope(tag, target, points):
    """Automation for one control: `points` are (beat, value), and before the first the value is the first's."""
    env = ET.Element(tag, Id='0')
    ET.SubElement(ET.SubElement(env, 'EnvelopeTarget'), 'PointeeId', Value=str(target))
    automation = ET.SubElement(env, 'Automation')
    events = ET.SubElement(automation, 'Events')
    for e in events_of(points):
        events.append(e)
    state = ET.SubElement(automation, 'AutomationTransformViewState')
    ET.SubElement(state, 'IsTransformPending', Value='false')
    ET.SubElement(state, 'TimeAndValueTransforms')
    return env


def make_clip(template, name, length, notes, color):
    clip = copy.deepcopy(template)
    clip.set('Id', '0')
    clip.set('Time', '0')
    clip.find('CurrentStart').set('Value', '0')
    clip.find('CurrentEnd').set('Value', str(length))
    for tag, value in [('LoopStart', 0), ('LoopEnd', length), ('StartRelative', 0), ('OutMarker', length), ('HiddenLoopStart', 0), ('HiddenLoopEnd', length)]:
        clip.find(f'Loop/{tag}').set('Value', str(value))
    clip.find('Loop/LoopOn').set('Value', 'false')
    clip.find('Name').set('Value', name)
    clip.find('Color').set('Value', str(color))
    clip.find('ScrollerTimePreserver/LeftTime').set('Value', '0')
    clip.find('ScrollerTimePreserver/RightTime').set('Value', str(length))
    keytracks = clip.find('Notes/KeyTracks')
    sample = copy.deepcopy(keytracks.find('KeyTrack'))
    event = dict(sample.find('Notes/MidiNoteEvent').attrib)
    for child in list(keytracks):
        keytracks.remove(child)
    note_id = 1
    for k, pitch in enumerate(sorted({p for _, _, p, _ in notes}, reverse=True)):
        kt = copy.deepcopy(sample)
        kt.set('Id', str(k))
        holder = kt.find('Notes')
        for child in list(holder):
            holder.remove(child)
        for t, d, p, v in sorted(notes):
            if p != pitch:
                continue
            e = ET.SubElement(holder, 'MidiNoteEvent', dict(event, Time=f'{t:.6g}', Duration=f'{d:.6g}', Velocity=str(v), NoteId=str(note_id)))
            e.tail = '\n'
            note_id += 1
        kt.find('MidiKey').set('Value', str(pitch))
        keytracks.append(kt)
    for store in ('PerNoteEventStore', 'NoteProbabilityGroups'):
        el = clip.find(f'Notes/{store}')
        for sub in list(el):
            for child in list(sub):
                sub.remove(child)
    clip.find('Notes/NoteIdGenerator/NextId').set('Value', str(note_id))
    return clip


def balance():
    """The set to open and play: faders as cut_stems.py balanced the stems (mix.json), and only the first
    sound of each part switched on, since every part is there once for each sound it can have. The sets
    made for rendering and capturing (L2_SILENT) keep every track on, and their faders go all the way down."""
    path = f'{HERE}/mix.json'
    levels = json.load(open(path)) if os.path.exists(path) else {}
    first = {}
    for t in tracks:
        part = 'lead' if t['part'] == 'twin' else t['part']
        first.setdefault(part, t['option'])
        t['on'] = t['option'] == first[part]
        if t['name'] in levels:
            t['gain'] = round(min(1.99, 10 ** (levels[t['name']] / 20)), 4)   # (a fader tops out at +6 dB)


def main():
    only = [a for a in sys.argv[1:] if not a.startswith('-')]   # parts to keep, for a small set to try something in
    if not os.environ.get('L2_SILENT'):
        balance()
    chosen = [t for t in tracks if not only or t['part'] in only]
    root = ET.fromstring(gzip.open(TEMPLATE, 'rb').read())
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

    next_pointee = max(int(e.get('Id')) for e in live.iter() if e.get('Id') and is_pointee(e.tag)) + 100
    for index, t in enumerate(chosen):
        track = copy.deepcopy(template_track)
        track.set('Id', str(index + 20))
        track.find('Name/EffectiveName').set('Value', t['name'])
        track.find('Name/UserName').set('Value', t['name'])
        track.find('Color').set('Value', str(t['color']))
        track.find('DeviceChain/Mixer/Volume/Manual').set('Value', str(t['gain']))
        track.find('DeviceChain/Mixer/Speaker/Manual').set('Value', 'true' if t.get('on', True) else 'false')
        holder_devices = track.find('DeviceChain/DeviceChain/Devices')
        made = sound_devices(t['sound'], t['fx'])
        for device in made:
            holder_devices.append(device)
        clip = make_clip(template_clip, t['name'], END, t['notes'], t['color'])
        track.find('DeviceChain/MainSequencer/ClipTimeable/ArrangerAutomation/Events').append(clip)
        # every automatable thing in a set has a number of its own
        for el in track.iter():
            if el.get('Id') and is_pointee(el.tag):
                el.set('Id', str(next_pointee))
                next_pointee += 1
        for tag, points in t.get('auto', {}).items():   # a knob of the track's first device, drawn over the song
            target = made[0].find(f'{tag}/AutomationTarget').get('Id')
            track.find('AutomationEnvelopes/Envelopes').append(envelope('AutomationEnvelope', target, points))
        if t.get('bends'):   # pitch bend lives in the clip: the first of a track's MIDI controllers
            target = track.find('.//MidiControllers/ControllerTargets.0').get('Id')
            clip.find('Envelopes/Envelopes').append(envelope('ClipEnvelope', target, t['bends']))
        holder.append(track)
    live.find('NextPointeeId').set('Value', str(next_pointee + 1))

    # the tempo: the song's own, with its step up for the last run drawn on the Main track
    main_track = live.find('MainTrack')
    first = SONG['tempo'][0]['bpm']
    main_track.find('.//Tempo/Manual').set('Value', str(first))
    for events in main_track.iter('Events'):
        found = [e for e in events if e.tag == 'FloatEvent' and e.get('Value') == '111']
        if not found:
            continue
        found[0].set('Value', str(first))
        last, k = first, 2
        for change in SONG['tempo'][1:]:
            for value in (last, change['bpm']):
                ET.SubElement(events, 'FloatEvent', Id=str(k), Time=str(change['at']), Value=str(value))
                k += 1
            last = change['bpm']
    if os.environ.get('L2_SILENT'):
        # For work that needs Live's audio engine running (Kontakt can't load an instrument without it):
        # every fader all the way down, the Main track's too, so nothing can reach the speakers.
        for mixer in [t.find('DeviceChain/Mixer') for t in holder] + [main_track.find('DeviceChain/Mixer')]:
            mixer.find('Volume/Manual').set('Value', '0.0003162277571')
    transport = live.find('Transport')
    transport.find('LoopOn').set('Value', 'false')
    transport.find('LoopStart').set('Value', '0')
    transport.find('LoopLength').set('Value', str(END))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    xml = b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding='utf-8')
    with gzip.open(OUT, 'wb') as fh:
        fh.write(xml)
    listing = [dict(name=t['name'], part=t['part'], option=t['option'], piece=t.get('piece')) for t in chosen]
    json.dump(dict(song=SONG['script'], beats=SONG['beats'], end=END, seconds=SONG['seconds'], tempo=SONG['tempo'], tracks=listing),
              open(f'{HERE}/tracks.json', 'w'), indent=1)
    print(f'{OUT}\n{len(chosen)} tracks, {sum(len(t["notes"]) for t in chosen)} notes, {len(xml) // 1024} KB of XML')
    if missing:
        print('no captured state yet for the Strat tones: ' + ', '.join(sorted(missing)) + ' (Kontakt will come up empty on those tracks)')


if __name__ == '__main__':
    main()
