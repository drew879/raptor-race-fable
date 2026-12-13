#!/usr/bin/env python3
"""Take the Strat's tones out of a set saved from Live, so make_set.py can put them on any track.

    python3 music/ableton/level-2/capture.py ["Level 2 Song Project/Capture.als"]

How a tone gets into that set (it needs hands in Kontakt's window, once for each tone):
  1. L2_SILENT=1 L2_OUT=".../Level 2 Song Project/Capture.als" python3 make_set.py lead rhythm
     A set with one track for each tone, Kontakt empty on each, and every fader all the way down.
  2. Open it in Live WITH THE AUDIO ENGINE ON. Kontakt can't load an instrument with the engine off:
     it waits for the audio thread for ever and Live hangs with it (2026-12-12). The faders being
     down, and the Mac muted, is what keeps it silent.
  3. On each track: open Kontakt's window, Show Presets, search for the tone's name, double-click it.
     For the lead tones also turn Pitch Bend Range (Main tab) all the way up, to 12 semitones.
  4. File, Save Live Set. The set's folder has to hold an "Ableton Project Info" folder, or Live asks
     for somewhere else to save.
  5. Run this. A track called "Lead guitar: 5150 Fuzz" gives devices/strat-5150-fuzz.state, and the
     first Kontakt found gives devices/kontakt.xml.gz (the plug-in as Live keeps it, without a state).
"""
import gzip
import os
import re
import sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
SET = sys.argv[1] if len(sys.argv) > 1 else f'{HERE}/Level 2 Song Project/Capture.als'
DEVICES = f'{HERE}/devices'


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


root = ET.fromstring(gzip.open(SET, 'rb').read())
os.makedirs(DEVICES, exist_ok=True)
wrote_device = False
for track in root.iter('MidiTrack'):
    name = track.find('Name/EffectiveName').get('Value')
    device = track.find('DeviceChain/DeviceChain/Devices/PluginDevice')
    if device is None or device.find('.//Vst3PluginInfo/Name').get('Value') != 'Kontakt 7':
        continue
    holder = device.find('.//ProcessorState')
    data = bytes.fromhex(''.join((holder.text or '').split()))
    if len(data) < 1000:
        print(f'{name}: Kontakt is empty here, nothing taken')
        continue
    tone = name.split(': ', 1)[-1]
    path = f'{DEVICES}/strat-{slug(tone)}.state'
    open(path, 'wb').write(data)
    print(f'{name}: {len(data) // 1024} KB -> {os.path.relpath(path, HERE)}')
    if not wrote_device:
        holder.text = None
        with gzip.open(f'{DEVICES}/kontakt.xml.gz', 'wb') as fh:
            fh.write(ET.tostring(device, encoding='utf-8'))
        wrote_device = True
        print('the plug-in itself -> devices/kontakt.xml.gz')
