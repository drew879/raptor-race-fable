#!/usr/bin/env python3
"""The level 2 song as a Live set made to be edited by hand, and kept in step with the song page.

    python3 music/ableton/level-2/make_edit_set.py               (write the set, or update it)
    python3 music/ableton/level-2/make_edit_set.py --check       (say what an update would do, and write nothing)
    python3 music/ableton/level-2/make_edit_set.py --take-song lead,drums:kick
    python3 music/ableton/level-2/make_edit_set.py --fresh       (start again from nothing; the old set goes to Backup)

make_set.py writes a set with every sound each part can have, for rendering options. This one is
Drew's to work in: only the sounds he picked (edit-picks.json), in groups that match the page's parts,
with the wind and risers as audio clips, the stalk's hush on the guitars, and the page's compressor
on the Main track.

The first run writes "Level 2 Song Edit Project/Level 2 Song Edit.als". Every run after that opens
the set as it was last saved from Live and changes only what the song changed: the notes of a part,
the dive bombs' pitch bend, the acid line's filter, where the stalk's hush lifts, the wind and riser
clips and the tempo. Instruments, effects, faders, names, new tracks and anything else are left as
they are. A thing that was changed by hand in Live is left alone too, and the run says so; if the
song changed the same thing, it says that and still leaves it, unless it is named with --take-song.

How it knows: written.json, beside the set, holds what this script last put there. What the set
holds now is compared with that. Tracks are found by a line in their info text (hover over a
track's title in Live), so they can be renamed and moved.

Before an update the set is copied into the project's Backup folder. Close the set in Live first:
Live keeps its own copy in memory, and its next save would undo the update.
"""
import copy
import datetime
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import make_set as M   # noqa: E402  (the notes, the sounds and the parts of a set that both scripts write)
import weather         # noqa: E402

OUT = os.environ.get('L2_EDIT_OUT', f'{HERE}/Level 2 Song Edit Project/Level 2 Song Edit.als')
PROJECT = os.path.dirname(OUT)
WRITTEN = f'{PROJECT}/written.json'
SAMPLES = 'Samples/Imported'
# Live's own sets, for the things the clip file make_set.py starts from doesn't have
GROUP_PATTERN = f'{M.CORE}/Templates/Podcast & Radio.als'   # a group track and an audio track
CLIP_PATTERN = f'{M.CORE}/Lessons/Demo Songs/Chuck Sutton - Patience (Live 12 Standard Demo).als'   # an audio clip
MARK = 'Raptor Race level 2: '

SONG, P, END = M.SONG, M.P, M.END
PICKS = json.load(open(f'{HERE}/edit-picks.json'))
LEVELS = json.load(open(f'{HERE}/mix.json'))   # each track's level in dB, as cut_stems.py balanced the page's stems
STALK_END = SONG['sections'][1]['at']

# ---------------------------------------------------------------- what is in the set
DRUMS = [('kick', 'Kick'), ('snare', 'Snare'), ('hat', 'Hat'), ('openHat', 'Open hat'), ('tom', 'Toms'), ('crash', 'Crash')]


def source(part, option=None, piece=None):
    found = [t for t in M.tracks if t['part'] == part and option in (None, t['option']) and t.get('piece') == piece]
    assert len(found) == 1, (part, option, piece, [t['name'] for t in found])
    return found[0]


# The song page turns the guitars down in the stalk after their amps (lead and twin to 0.4, rhythm to 0.22).
# Here that is a Utility after the Strat, with its Gain drawn, so the faders stay free.
LAYOUT = [
    dict(group='lead', name='Lead guitars', color=14, tracks=[
        dict(key='lead', name='Lead guitar', src=source('lead', PICKS['lead']), hush=0.4),
        dict(key='twin', name='Twin guitar', src=source('twin', PICKS['lead']), hush=0.4)]),
    dict(key='rhythm', name='Rhythm guitar', src=source('rhythm', PICKS['rhythm']), hush=0.22, part='rhythm'),
    dict(key='bass', name='Bass', src=source('bass', PICKS['bass']), part='bass'),
    dict(group='drums', name='Drums', color=4, tracks=[
        dict(key=f'drums:{piece}', name=name, src=source('drums', PICKS['drums'], piece)) for piece, name in DRUMS]),
    dict(group='synth', name='Synths', color=25, tracks=[
        dict(key='acid', name='Acid line', src=source('acid')),
        dict(key='pulse', name='Pulse', src=source('pulse')),
        dict(key='synthLead', name='Synth lead (canyon)', src=source('synthLead')),
        dict(key='drone', name='Drone (stalk)', src=source('drone')),
        dict(key='wind', name='Wind', audio=True, color=26),
        dict(key='riser', name='Risers', audio=True, color=26)]),
]

UTILITY = 'Devices/Audio Effects/Utility/Wide Stereo.adv'
# The options page runs its mix through a gain of 1.9, a compressor (threshold -12 dB, knee 6, ratio 5,
# attack 4 ms, release 140 ms), a gain of 0.62 and a soft ceiling that tops out at 0.93. The browser's
# compressor bends from its threshold up to 6 dB over it, runs at 5 to 1 above that on a line that
# meets a threshold of -9.5 dB, and adds 4.6 dB of make-up by itself. Live's knee is centred on its
# threshold, so: threshold -9.5 less the 5.6 dB the first gain adds, and one output gain for all three
# (5.6 + 4.6 - 4.2). Close to the page, not the same: the two compressors time their release differently,
# and the ceiling here is a limiter where the page's is a curve that starts to bend at 0.78.
PAGE_COMPRESSOR = ('Devices/Audio Effects/Compressor/Generic Compressor.adv', 'Page compressor',
                   {'Threshold': round(10 ** (-15.1 / 20), 5), 'Ratio': 5, 'Attack': 4, 'Release': 140, 'Knee': 6, 'Gain': 6.0, 'GainCompensation': 'false'})
PAGE_CEILING = ('Devices/Audio Effects/Limiter/Upper Ceiling.adv', 'Page ceiling', {'Ceiling': -0.6})


def fader(db, times=1.0):
    return round(min(1.99, 10 ** (db / 20) * times), 4)   # (a fader tops out at +6 dB)


def midi_specs():
    for entry in LAYOUT:
        for t in entry.get('tracks', [entry]):
            if not t.get('audio'):
                yield t


# ---------------------------------------------------------------- what the song says should be there
def seconds_beat(seconds):
    bars = SONG['barSeconds']
    bar = max(k for k in range(len(bars) - 1) if bars[k] <= seconds + 1e-9)
    return bar * 4 + (seconds - bars[bar]) * 4 / (bars[bar + 1] - bars[bar])


def weather_clip(kind, n, name, winds, risers):
    """One audio clip: where it sits, how long it is, and what is in its file."""
    spans = [weather.wind_span(SONG, w) for w in winds] + [weather.riser_span(SONG, r) for r in risers]
    t0 = min(t for t, _ in spans)
    seconds = max(t + d for t, d in spans) - t0
    at = min(e['at'] for e in winds + risers)
    beats = seconds_beat(t0 + seconds) - at
    # warp markers that play the file at its own speed: its ends, and any step in the tempo inside it
    markers = [[0, 0]] + [[weather.beat_seconds(SONG, c['at']) - t0, c['at'] - at] for c in SONG['tempo'][1:] if at < c['at'] < at + beats] + [[seconds, beats]]
    return dict(file=f'{kind}-{n}.wav', name=name, at=at, beats=round(beats, 6), t0=round(t0, 6), seconds=round(seconds, 6),
                markers=[[round(s, 6), round(b, 6)] for s, b in markers], winds=winds, risers=risers)


def section_at(beat):
    found = [s for s in SONG['sections'] if s['at'] <= beat + 1e-6]
    return found[-1]['name'] if beat < SONG['beats'] - 1e-6 else None


def weather_items():
    runs = []   # gusts that run into each other make one clip
    for w in sorted(P['wind'], key=lambda w: w['at']):
        if runs and w['at'] <= runs[-1][-1]['at'] + runs[-1][-1]['len'] + 1e-6:
            runs[-1].append(w)
        else:
            runs.append([w])
    winds = [weather_clip('wind', k + 1, f'Wind: {section_at(run[0]["at"])}', run, []) for k, run in enumerate(runs)]
    risers = []
    for k, r in enumerate(sorted(P['riser'], key=lambda r: r['at'])):
        into = section_at(r['at'] + r['len'])
        risers.append(weather_clip('riser', k + 1, f'Riser: {into}' if into else 'Riser: the pounce', [], [r]))   # (named for what it leads into)
    return {key: dict(clips=[[c['at'], c['beats']] for c in made], made=made) for key, made in (('wind', winds), ('riser', risers))}


def note_key(n):
    return (round(n[0], 3), n[2], round(n[1], 3))


def tidy(notes):
    """A clip in Live can't hold two notes of one pitch at once, and the song writes some: a kick on top of a
    kick, a ringing chord on top of a muted one. Of two that start together Live plays the first in the file
    and drops the other (measured in round 1's frozen kick: a 110 and a 117 on one beat came out as the 110).
    The same is done here, so the set reads back the same after Live has saved it."""
    out, last = [], {}
    for at, length, pitch, velocity in sorted(notes):
        note, before = [float(f'{at:.6g}'), float(f'{length:.6g}'), pitch, velocity], last.get(pitch)
        if before is not None and abs(note[0] - before[0]) < 1e-6:
            continue
        if before is not None and note[0] < before[0] + before[1] - 1e-6:
            before[1] = round(note[0] - before[0], 6)
        out.append(note)
        last[pitch] = note
    return sorted(out, key=note_key)


def song_items():
    """Everything this script keeps in step with the song, by name."""
    items = {}
    for t in midi_specs():
        src = t['src']
        items[t['key']] = dict(end=END, notes=tidy(src['notes']), bends=[[b, v] for b, v in src.get('bends', [])])
        for tag, points in src.get('auto', {}).items():
            items[f'auto:{t["key"]}'] = [[a, v] for a, v in points]
        if t.get('hush'):
            items[f'hush:{t["key"]}'] = [[STALK_END, t['hush']], [STALK_END, 1.0]]
    items.update(weather_items())
    items['tempo'] = dict(first=SONG['tempo'][0]['bpm'], steps=[[c['at'], v] for last, c in zip(SONG['tempo'], SONG['tempo'][1:]) for v in (last['bpm'], c['bpm'])])
    return items


def same(a, b):
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool):
        return abs(a - b) <= max(2e-3, 1e-5 * abs(b))
    return a == b


# ---------------------------------------------------------------- reading and writing those things in a set
def marker(track):
    found = re.search(re.escape(MARK) + r'([\w:]+)', track.find('Name/Annotation').get('Value'))
    return found.group(1) if found else None


def find_track(live, key):
    return next((t for t in live.find('Tracks') if marker(t) == key), None)


def env_points(holder, target):
    """The points of the automation drawn for one control, or None where nothing is drawn."""
    for env in holder:
        if env.find('EnvelopeTarget/PointeeId').get('Value') == target:
            return [[float(e.get('Time')), float(e.get('Value'))] for e in env.find('Automation/Events')][1:]   # (the first holds the value before the song starts)
    return None


def set_env(holder, tag, target, points):
    for env in list(holder):
        if env.find('EnvelopeTarget/PointeeId').get('Value') == target:
            holder.remove(env)
    env = M.envelope(tag, target, [tuple(p) for p in points])
    env.set('Id', str(max([int(e.get('Id')) for e in holder] + [-1]) + 1))
    holder.append(env)


def midi_events(track):
    return track.find('DeviceChain/MainSequencer/ClipTimeable/ArrangerAutomation/Events')


def bend_target(track):
    return track.find('.//MidiControllers/ControllerTargets.0').get('Id')


def read_midi(track):
    clips = list(midi_events(track))
    if len(clips) != 1 or clips[0].tag != 'MidiClip' or abs(float(clips[0].get('Time'))) > 1e-6:
        return 'cut up or moved'
    clip, notes = clips[0], []
    for kt in clip.find('Notes/KeyTracks'):
        pitch = int(kt.find('MidiKey').get('Value'))
        notes += [[float(e.get('Time')), float(e.get('Duration')), pitch, float(e.get('Velocity'))] for e in kt.find('Notes') if e.get('IsEnabled', 'true') == 'true']
    return dict(end=float(clip.find('CurrentEnd').get('Value')), notes=sorted(notes, key=note_key), bends=env_points(clip.find('Envelopes/Envelopes'), bend_target(track)) or [])


def write_midi(track, value, pattern, name=None, color=None):
    events = midi_events(track)
    old = next(iter(events), None)
    for clip in list(events):
        events.remove(clip)
    name = name if name is not None else old.find('Name').get('Value')
    color = color if color is not None else old.find('Color').get('Value')
    clip = M.make_clip(pattern, name, value['end'], [tuple(n) for n in value['notes']], color)
    if value['bends']:   # pitch bend lives in the clip: the first of a track's MIDI controllers
        set_env(clip.find('Envelopes/Envelopes'), 'ClipEnvelope', bend_target(track), value['bends'])
    events.append(clip)


def devices_of(track):
    return track.find('DeviceChain/DeviceChain/Devices')


def knob(track, key):
    """The control whose automation belongs to the song: the acid line's filter, or the hush's gain."""
    if key.startswith('auto:'):
        found = [d.find('Filter_Frequency/AutomationTarget') for d in devices_of(track) if d.tag == 'Drift']
    else:
        found = [d.find('Gain/AutomationTarget') for d in devices_of(track) if d.tag == 'StereoGain' and d.find('UserName').get('Value') == 'Stalk hush']
    return found[0].get('Id') if found else None


def audio_events(track):
    return track.find('DeviceChain/MainSequencer/Sample/ArrangerAutomation/Events')


def read_audio(track):
    return [[float(c.get('Time')), float(c.find('CurrentEnd').get('Value')) - float(c.get('Time'))] for c in audio_events(track)]


def number(x):
    return f'{x:.10g}'


def write_audio(track, value, pattern=None, color=None):
    events = audio_events(track)
    old = next(iter(events), None)
    pattern = pattern if pattern is not None else old
    color = color if color is not None else old.find('Color').get('Value')
    for clip in list(events):
        events.remove(clip)
    os.makedirs(f'{PROJECT}/{SAMPLES}', exist_ok=True)
    for k, c in enumerate(value['made']):
        path = f'{PROJECT}/{SAMPLES}/{c["file"]}'
        samples = weather.render(SONG, c['winds'], c['risers'], c['t0'], c['seconds'], seed=2 + k)
        weather.write_wav(path, samples)
        clip = copy.deepcopy(pattern)
        clip.set('Id', str(k))
        clip.set('Time', number(c['at']))
        clip.find('CurrentStart').set('Value', number(c['at']))
        clip.find('CurrentEnd').set('Value', number(c['at'] + c['beats']))
        for tag, v in [('LoopStart', 0), ('LoopEnd', c['beats']), ('StartRelative', 0), ('OutMarker', c['beats']), ('HiddenLoopStart', 0), ('HiddenLoopEnd', c['beats'])]:
            clip.find(f'Loop/{tag}').set('Value', number(v))
        clip.find('Loop/LoopOn').set('Value', 'false')
        clip.find('Name').set('Value', c['name'])
        clip.find('Color').set('Value', str(color))
        clip.find('ScrollerTimePreserver/LeftTime').set('Value', '0')
        clip.find('ScrollerTimePreserver/RightTime').set('Value', number(c['beats']))
        for holder in ('Envelopes/Envelopes', 'WarpMarkers', 'SavedWarpMarkersForStretched'):
            for child in list(clip.find(holder)):
                clip.find(holder).remove(child)
        for m, (sec, beat) in enumerate(c['markers']):
            ET.SubElement(clip.find('WarpMarkers'), 'WarpMarker', Id=str(m), SecTime=number(sec), BeatTime=number(beat))
        clip.find('IsWarped').set('Value', 'true')
        # Re-Pitch: at the song's own tempo the file plays untouched (Complex took up to 0.9 dB off the noise),
        # and if the tempo is changed the clips still land on their bars, a little higher or lower in pitch
        clip.find('WarpMode').set('Value', '3')
        clip.find('HiQ').set('Value', 'true')
        ref = clip.find('SampleRef')
        for tag, v in [('RelativePathType', 3), ('RelativePath', f'{SAMPLES}/{c["file"]}'), ('Path', path), ('Type', 2), ('LivePackName', ''), ('LivePackId', ''),
                       ('OriginalFileSize', os.path.getsize(path)), ('OriginalCrc', 0)]:   # (3: in the set's own project folder)
            ref.find(f'FileRef/{tag}').set('Value', str(v))
        ref.find('LastModDate').set('Value', str(int(os.path.getmtime(path))))
        ref.find('DefaultDuration').set('Value', str(len(samples)))
        ref.find('DefaultSampleRate').set('Value', str(weather.SR))
        events.append(clip)


def tempo_events(live):
    main = live.find('MainTrack')
    target = main.find('DeviceChain/Mixer/Tempo/AutomationTarget').get('Id')
    for env in main.find('AutomationEnvelopes/Envelopes'):
        if env.find('EnvelopeTarget/PointeeId').get('Value') == target:
            return env.find('Automation/Events')
    return None


def read_tempo(live):
    events = tempo_events(live)
    if events is None:
        return None
    return dict(first=float(events[0].get('Value')), steps=[[float(e.get('Time')), float(e.get('Value'))] for e in events][1:])


def write_tempo(live, value):
    events = tempo_events(live)
    for e in list(events)[1:]:
        events.remove(e)
    events[0].set('Value', number(value['first']))
    for k, (at, bpm) in enumerate(value['steps']):
        ET.SubElement(events, 'FloatEvent', Id=str(k + 2), Time=number(at), Value=number(bpm))
    live.find('MainTrack/DeviceChain/Mixer/Tempo/Manual').set('Value', number(value['first']))


def midi_pattern():
    return copy.deepcopy(next(ET.fromstring(gzip.open(M.TEMPLATE, 'rb').read()).iter('MidiClip')))


class Item:
    """One thing kept in step with the song: how to read it from a set, and how to put it there."""

    def __init__(self, key, live, pattern):
        self.key, self.live, self.pattern = key, live, pattern
        self.track = None if key == 'tempo' else find_track(live, key.split(':', 1)[1] if key.split(':')[0] in ('auto', 'hush') else key)
        self.kind = 'tempo' if key == 'tempo' else 'audio' if key in ('wind', 'riser') else 'knob' if key.split(':')[0] in ('auto', 'hush') else 'midi'

    def read(self):
        """What the set holds now, in the shape `shown` gives; None when the track or device is gone."""
        if self.kind == 'tempo':
            return read_tempo(self.live)
        if self.track is None:
            return None
        if self.kind == 'midi':
            return read_midi(self.track) if self.track.tag == 'MidiTrack' else None
        if self.kind == 'audio':
            return read_audio(self.track) if self.track.tag == 'AudioTrack' else None
        target = knob(self.track, self.key)
        return None if target is None else (env_points(self.track.find('AutomationEnvelopes/Envelopes'), target) or [])

    def shown(self, value):
        """The part of a value that can be read back out of a set."""
        return value['clips'] if self.kind == 'audio' else value

    def write(self, value):
        if self.kind == 'tempo':
            write_tempo(self.live, value)
        elif self.kind == 'midi':
            write_midi(self.track, value, self.pattern)
        elif self.kind == 'audio':
            write_audio(self.track, value)
        else:
            set_env(self.track.find('AutomationEnvelopes/Envelopes'), 'AutomationEnvelope', knob(self.track, self.key), value)


# ---------------------------------------------------------------- a new set
def renumber(el, state):
    """Every automatable thing in a set has a number of its own."""
    for e in el.iter():
        if e.get('Id') and M.is_pointee(e.tag):
            e.set('Id', str(state['next']))
            state['next'] += 1


def dress(track, number_, t, group, gain):
    track.set('Id', str(number_))
    for tag in ('EffectiveName', 'UserName'):
        track.find(f'Name/{tag}').set('Value', t['name'])
    track.find('Name/Annotation').set('Value', f'{MARK}{t["key"]}. The song scripts find this track by this line, so its name is free to change.')
    track.find('Color').set('Value', str(t['color']))
    track.find('TrackGroupId').set('Value', str(group))
    routing = track.find('DeviceChain/AudioOutputRouting')
    routing.find('Target').set('Value', 'AudioOut/Main' if group < 0 else 'AudioOut/GroupTrack')
    routing.find('UpperDisplayString').set('Value', 'Master' if group < 0 else 'Group')
    track.find('DeviceChain/Mixer/Volume/Manual').set('Value', str(gain))
    track.find('DeviceChain/Mixer/Speaker/Manual').set('Value', 'true')
    for child in list(track.find('AutomationEnvelopes/Envelopes')):
        track.find('AutomationEnvelopes/Envelopes').remove(child)


def one_slot(track):
    """The pattern set has eight scenes and this one has one: a track holds a clip slot for each scene."""
    for holder in list(track.iter('ClipSlotList')) + list(track.iter('Slots')):
        for child in list(holder)[1:]:
            holder.remove(child)


def empty(holder):
    for child in list(holder):
        holder.remove(child)


def named(path, name, settings):
    device = M.effect(path, settings)
    device.find('UserName').set('Value', name)
    return device


def build():
    root = ET.fromstring(gzip.open(M.TEMPLATE, 'rb').read())
    live = root.find('LiveSet')
    holder = live.find('Tracks')
    midi = holder.find('MidiTrack')
    pattern = copy.deepcopy(next(midi.iter('MidiClip')))
    holder.remove(midi)
    empty(midi.find('DeviceChain/MainSequencer/ClipSlotList/ClipSlot/ClipSlot/Value'))
    empty(devices_of(midi))
    other = ET.fromstring(gzip.open(GROUP_PATTERN, 'rb').read()).find('LiveSet/Tracks')
    group, audio = other.find('GroupTrack'), other.find('AudioTrack')
    for t in (group, audio):
        one_slot(t)
        empty(devices_of(t))
    audio_clip = copy.deepcopy(next(ET.fromstring(gzip.open(CLIP_PATTERN, 'rb').read()).iter('AudioClip')))

    state = dict(next=max(int(e.get('Id')) for e in live.iter() if e.get('Id') and M.is_pointee(e.tag)) + 100, track=20)
    items, levels = song_items(), PICKS['levels']

    def add(pattern_track, t, group_id, gain):
        track = copy.deepcopy(pattern_track)
        dress(track, state['track'], t, group_id, gain)
        state['track'] += 1
        holder.append(track)
        return track

    def add_part(t, group_id, times):
        if t.get('audio'):
            track = add(audio, t, group_id, fader(LEVELS['Synth: wind and risers']))
            renumber(track, state)
            write_audio(track, items[t['key']], audio_clip, t['color'])
            return
        src = t['src']
        t = dict(t, color=src['color'])
        level = LEVELS[src['name']]
        over = level > 6   # (a fader tops out at +6 dB: past that the level goes into a Utility and the fader sits at 0)
        track = add(midi, t, group_id, fader(0 if over else level, times))
        made = M.sound_devices(src['sound'], src['fx'])
        if over:
            made.append(named(UTILITY, 'Level', {'StereoWidth': 1, 'Gain': round(10 ** (level / 20), 4)}))
        if t.get('hush'):
            made.append(named(UTILITY, 'Stalk hush', {'StereoWidth': 1, 'Gain': 1}))
        for k, device in enumerate(made):
            device.set('Id', str(k))
            devices_of(track).append(device)
        renumber(track, state)
        write_midi(track, items[t['key']], pattern, t['name'], t['color'])
        for key in (f'auto:{t["key"]}', f'hush:{t["key"]}'):
            if key in items:
                set_env(track.find('AutomationEnvelopes/Envelopes'), 'AutomationEnvelope', knob(track, key), items[key])

    for entry in LAYOUT:
        if 'group' in entry:
            head = add(group, dict(entry, key=f'group:{entry["group"]}'), -1, fader(0, levels[entry['group']]))
            renumber(head, state)
            for t in entry['tracks']:
                add_part(t, int(head.get('Id')), 1.0)
        else:
            add_part(entry, -1, levels[entry['part']])

    main = live.find('MainTrack')
    for k, (path, name, settings) in enumerate((PAGE_COMPRESSOR, PAGE_CEILING)):
        device = named(path, name, settings)
        device.set('Id', str(k))
        devices_of(main).append(device)
        renumber(device, state)
    live.find('NextPointeeId').set('Value', str(state['next'] + 1))
    write_tempo(live, items['tempo'])
    transport = live.find('Transport')
    transport.find('LoopOn').set('Value', 'false')
    transport.find('LoopStart').set('Value', '0')
    transport.find('LoopLength').set('Value', str(END))
    return root, items


# ---------------------------------------------------------------- the set that is already there
def update(root, written, take, report):
    live = root.find('LiveSet')
    new, pattern, kept = song_items(), None, dict(written.get('items', {}))
    for key, want in new.items():
        item = Item(key, live, None)
        have, old = item.read(), kept.get(key)
        if have is None:
            report.append((key, 'not in the set any more (its track or device is gone), so left out'))
            continue
        untouched = same(have, item.shown(old)) if old is not None else same(have, item.shown(want))
        moved = old is None or not same(old, want)
        if untouched and not moved:
            continue
        if not untouched and not moved and key not in take:
            report.append((key, 'changed in Live, kept as it is'))
            continue
        if not untouched and key not in take:
            report.append((key, f'changed in Live and changed in the song: kept as it is in Live (--take-song {key} takes the song\'s)'))
            continue
        if item.kind == 'midi' and pattern is None:
            pattern = midi_pattern()
        item.pattern = pattern
        item.write(want)
        kept[key] = want
        report.append((key, 'updated from the song' if untouched else 'the song\'s put back, over what was changed in Live'))
    return kept


def overlaps(items):
    """Notes of one pitch that run into each other: Live shortens the first, which would read as a change made by hand."""
    found = 0
    for key, value in items.items():
        if isinstance(value, dict) and 'notes' in value:
            last = {}
            for at, length, pitch, _ in value['notes']:
                if pitch in last and at < last[pitch] - 1e-6:
                    found += 1
                last[pitch] = at + length
    return found


def save(root, items):
    os.makedirs(f'{PROJECT}/Ableton Project Info', exist_ok=True)   # (without this folder Live asks for Save As)
    xml = b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding='utf-8')
    with gzip.open(OUT, 'wb') as fh:
        fh.write(xml)
    json.dump(dict(song=SONG['script'], items=items), open(WRITTEN, 'w'))


def backup(why):
    os.makedirs(f'{PROJECT}/Backup', exist_ok=True)
    stamp = datetime.datetime.now().strftime('%Y-%m-%d %H%M%S')
    path = f'{PROJECT}/Backup/{os.path.basename(OUT)[:-4]} [{stamp}] {why}.als'
    shutil.copy2(OUT, path)
    return path


def main():
    args = sys.argv[1:]
    take = set(args[args.index('--take-song') + 1].split(',')) if '--take-song' in args else set()
    check = '--check' in args
    if '--fresh' in args or not os.path.exists(OUT):
        if check:
            return print(f'{OUT} is not there yet: a run would write it new.')
        if os.path.exists(OUT):
            print('the old set is kept as ' + backup('before a fresh start'))
        root, items = build()
        save(root, items)
        tracks = root.find('LiveSet/Tracks')
        print(f'{OUT}\nnew: {len(tracks)} tracks ({sum(t.tag == "GroupTrack" for t in tracks)} of them groups), song {SONG["script"]}')
        assert not overlaps(items)
        return
    root = ET.fromstring(gzip.open(OUT, 'rb').read())
    written = json.load(open(WRITTEN)) if os.path.exists(WRITTEN) else {}
    report = []
    items = update(root, written, take, report)
    unknown = take - set(song_items())
    print(f'{OUT}\nsong {written.get("song", "unknown")} -> {SONG["script"]}')
    for key, what in report:
        print(f'  {key:14s} {what}')
    if unknown:
        print('  no such thing to take: ' + ', '.join(sorted(unknown)) + '  (the names are: ' + ', '.join(song_items()) + ')')
    wrote = [k for k, what in report if what.startswith(('updated', 'the song'))]
    if not wrote:
        return print('nothing to update: the set is in step with the song.' if not report else 'nothing written.')
    if check:
        return print('--check: nothing written.')
    print('the set as it was is kept as ' + backup('before update'))
    save(root, items)
    if subprocess.run(['pgrep', '-x', 'Live'], capture_output=True).returncode == 0:
        print('Live is running. If this set is open there, close it without saving and open it again: Live\'s own copy is the old one.')


if __name__ == '__main__':
    main()
