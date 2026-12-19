#!/usr/bin/env python3
"""Cut the level 2 song into the files the game plays, from Live's frozen tracks and Drew's picks.

    python3 music/ableton/level-2/cut_game.py

Three files in public/music/gobi, starting at the top of the song:
  band.m4a   everything that plays whatever the player does: rhythm guitar, bass, drums, the acid
             line, the pulse, the drone, the wind and the risers (stereo)
  lead.m4a   the lead guitar with its twin, dives and squeals (stereo). The game lets it through
             note by note, as the amber is collected.
  synth.m4a  the canyon's synth lead, four bars of it (stereo). Let through the same way. Since
             2026-12-19 it is Drew and Aidan's take: the sound, level and reverb Drew picked on the
             instrument bench page (synth-pick.json), playing the notes they changed in Live
             (synth-edit.json), from the one-track set make_take_set.py writes. `cut_game.py synth`
             makes this file alone and leaves the others as they are.
  wail-b.m4a, wail-e.m4a
             the guitar's wail on a hidden find, on B for the first and E for the other two. Apart from
             the lead, so a find that is passed by makes no sound.
and song.json: how long they are, and where in the song the synth's file starts.

The frozen tracks are round 1's ("Level 2 Song Project"), at the faders in mix.json, with the lead
at Drew's 110% and hushed in the stalk as the song page has it. The lead's highest notes, which
the sampled guitar doesn't have, are put in from its own top note (see TOP below). Needs ffmpeg and
afconvert.
"""
import array
import json
import math
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ONLY = set(sys.argv[1:])   # (`synth`: that file alone)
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


# The sampled Strat (Shreddage 3.5 Stratus FREE) has nothing above the E at the 12th fret of the high
# string: a higher note is silent, in every tone, and the note before it is heard dying away instead.
# The tune goes up to the A. So each note over TOP is made from one of the guitar's own top Es, a clean
# one, played a little faster: these, in turn, by the beat they start on (as written, an octave up).
TOP = 88
GOOD = [44.5, 64, 112, 117.5, 128, 121.5, 160, 113.5, 137.5, 162, 129.5]
LONG = 65.5   # a longer one, for a note too far up for the others to last
# The pounce's last note is one of them, and should ring for over two seconds. The longest clean held
# note is the one under the third find (E): up two semitones, its middle gone round again, and let fade.
POUNCE, HELD = 224, 203
# Drew heard the dropped note here as a pause and kept it: a rest, with no amber (REST in docs/level-2/make-course.mjs).
REST = [61]
# The plain notes that stood in for the wail at the finds go too: the wail has that place to itself.
FINDS = [71, 155, 203]


def patch_lead(wav):
    raw = f'{wav}.f32'
    run(['-i', wav, '-f', 'f32le', '-ac', '2', '-ar', str(SR), raw])
    x = array.array('f')
    with open(raw, 'rb') as f:
        x.frombytes(f.read())
    was = x[:]
    parts = SONG['parts']
    starts = sorted(n['at'] for k in ('lead', 'dive', 'squeal') for n in parts[k])
    length = {n['at']: n['len'] for n in parts['lead'] + parts['squeal']}
    pitch = {n['at']: n['midi'] for n in parts['lead']}
    after = lambda beat: next((b for b in starts if b > beat + 1e-6), SONG['beats'] + 8)  # noqa: E731
    EDGE = 0.004   # a pick's first sound comes this much before its beat

    def clip(beat, up, seconds_):
        """A note from the recording as it was, moved in pitch by playing it faster or slower."""
        k = 2 ** (up / 12)
        a = (seconds(beat) - EDGE) * SR
        n = int(min(seconds_, (seconds(after(beat)) - seconds(beat) - 0.002) / k) * SR)
        out = []
        for i in range(n):
            p = a + i * k
            j = int(p)
            f = p - j
            frame = []
            for c in (0, 1):
                y0, y1, y2, y3 = (was[2 * (j + d) + c] for d in (-1, 0, 1, 2))
                frame.append(y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0))))
            out.append(frame)
        return out

    def lay(beat, frames, until):
        """Put it in place of whatever is there, up to the next note."""
        a = round((seconds(beat) - EDGE) * SR)
        z = round((until - EDGE) * SR)
        fade_in, fade_out = int(0.002 * SR), int(0.012 * SR)
        for i in range(a, min(z, len(x) // 2)):
            k = i - a
            new = min(1, k / fade_in) * max(0.0, min(1, (len(frames) - k) / fade_out)) if k < len(frames) else 0.0
            old = max(0.0, 1 - k / fade_in) + max(0.0, 1 - (z - i) / fade_in)
            for c in (0, 1):
                x[2 * i + c] = old * x[2 * i + c] + (new * frames[k][c] if new else 0.0)

    high = [b for b in starts if pitch.get(b, 0) > TOP and b not in REST and b != POUNCE]
    for k, beat in enumerate(high):
        up = pitch[beat] - TOP
        source = LONG if up > 3 else GOOD[k % len(GOOD)]
        assert pitch[source] == TOP
        lay(beat, clip(source, up, seconds(beat + length[beat]) - seconds(beat) + EDGE), seconds(after(beat)))
    print(f'{len(high)} notes over the guitar\'s top put in, and the pounce\'s')
    for beat in REST + FINDS:
        lay(beat, [], seconds(after(beat)))

    held = clip(HELD, 2, 9)
    tune = [a + b for a, b in held]
    end = len(held) - int(0.02 * SR)
    over = int(0.05 * SR)
    # go round where the wave lines up best with itself
    best = max(range(int(0.12 * SR), int(0.26 * SR)), key=lambda s: sum(tune[s + i] * tune[end - over + i] for i in range(0, over, 3)))
    ring = held[:end]
    total = int(2.2 * SR)
    while len(ring) < total:
        join = len(ring) - over
        for i in range(over):
            k = i / over
            ring[join + i] = [ring[join + i][c] * (1 - k) + held[best + i][c] * k for c in (0, 1)]
        ring += held[best + over:end]
    ring = [[v * math.exp(-max(0, i / SR - 0.35) / 0.75) for v in f] for i, f in enumerate(ring[:total])]
    lay(POUNCE, ring, LENGTH + EDGE)

    with open(raw, 'wb') as f:
        x.tofile(f)
    r = run(['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', raw, '-c:a', 'pcm_s24le', wav])
    assert r.returncode == 0, r.stderr[-900:]
    os.remove(raw)


# How loud the squeal is, in dB: set so it measures 2 dB over the lead's notes in one channel. And the tone it is given.
SQUEAL = -25.5
AMP = ("firequalizer=zero_phase=on:gain_entry='entry(0,-13);entry(1300,-13);entry(2000,7);entry(2600,8);entry(3150,4);"
       "entry(4000,1);entry(5000,-4);entry(6300,-18);entry(8000,-26);entry(20000,-30)'")


def squeal(lead_wav, out, up):
    """The wail: Drew's pick, "2. Squeal", from the page of real-guitar wails (2026-12-17). The held E
    under the third find, gone round so that it lasts, played faster: bent up a semitone into a pitch
    `up` semitones over that E, with a wide shake, pushed a little sharp, and one echo.

    Played faster, the amp's own tone moves up with the note: what comes out is nearly one pure pitch
    with a fizz on top, and Drew heard "a different guitar". So AMP puts the lead's tone back (its bite
    is at 2 to 2.5 kHz and it has next to nothing over 6), and the same bend an octave down, close to
    how the guitar was really recorded, sits quietly under it."""
    raw = f'{out}.f32'
    run(['-ss', f'{seconds(HELD) - 0.004:.6f}', '-t', '0.60', '-i', lead_wav, '-f', 'f32le', '-ac', '2', '-ar', str(SR), raw])
    x = array.array('f')
    with open(raw, 'rb') as f:
        x.frombytes(f.read())
    held = [(x[2 * i], x[2 * i + 1]) for i in range(len(x) // 2)]
    tune = [a + b for a, b in held]
    end, over = len(held) - int(0.01 * SR), int(0.06 * SR)
    best = max(range(int(0.12 * SR), int(0.24 * SR)), key=lambda s: sum(tune[s + i] * tune[end - over + i] for i in range(0, over, 2)))
    tone = held[:end]
    while len(tone) < 5 * SR:
        join = len(tone) - over
        for i in range(over):
            k = i / over
            tone[join + i] = tuple(tone[join + i][c] * (1 - k) + held[best + i][c] * k for c in (0, 1))
        tone += held[best + over:end]

    def ease(v):
        v = max(0.0, min(1.0, v))
        return v * v * (3 - 2 * v)

    long, grit = 1.1, 7.2
    p, made, under = 0.0, [], []
    for i in range(int(long * SR)):
        t = i / SR
        j = int(p)
        f = p - j
        frame = []
        for c in (0, 1):
            y0, y1, y2, y3 = (tone[max(0, j + d)][c] for d in (-1, 0, 1, 2))
            frame.append(y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0))))
        swell = min(1, t / 0.002) * min(1, max(0.0, (long - t) / 0.16))
        made.append([math.tanh(grit * v) / grit * swell for v in frame])
        h, g = divmod(p / 2, 1)
        under.append([(tone[int(h)][c] * (1 - g) + tone[int(h) + 1][c] * g) * swell for c in (0, 1)])
        shake = 0.6 * ease((t - 0.12) / 0.35) * math.sin(2 * math.pi * 6.3 * (t - 0.12))
        p += 2 ** ((up - 1 + ease(t / 0.1) + shake + 0.5 * ease((t - 0.5) / 0.5)) / 12)
    a = array.array('f', (v for frame in made for v in frame))
    with open(raw, 'wb') as f:
        a.tofile(f)
    toned = f'{raw}.toned'
    r = run(['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', raw, '-af', AMP, '-f', 'f32le', '-ac', '2', '-ar', str(SR), toned])
    assert r.returncode == 0, r.stderr[-900:]
    x = array.array('f')
    with open(toned, 'rb') as f:
        x.frombytes(f.read())
    os.remove(toned)
    made = [[x[2 * i], x[2 * i + 1]] for i in range(min(len(made), len(x) // 2))]
    # (the filter puts the pick a few milliseconds late: back to the front with it)
    peak = max(abs(v) for frame in made[:SR // 2] for v in frame)
    first = max(0, next(i for i, frame in enumerate(made) if max(map(abs, frame)) > 0.25 * peak) - int(0.004 * SR))
    made, under = made[first:], under[:len(made) - first]
    n = int(0.7 * SR)
    loud = lambda fr: math.sqrt(sum(a * a + b * b for a, b in fr[:n]) / (2 * n))  # noqa: E731
    top, low = 1 / loud(made), 10 ** (-9 / 20) / loud(under)
    made = [[made[i][c] * top + under[i][c] * low for c in (0, 1)] for i in range(len(made))]
    level = 10 ** (SQUEAL / 20) / loud(made)
    made = [[v * level for v in frame] for frame in made] + [[0.0, 0.0]] * int(0.5 * SR)
    back = int(0.33 * SR)
    a = array.array('f')
    for i, frame in enumerate(made):
        a.extend(frame[c] + (0.2 * made[i - back][c] if i >= back else 0.0) for c in (0, 1))
    with open(raw, 'wb') as f:
        a.tofile(f)
    r = run(['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', raw, '-c:a', 'pcm_s24le', out])
    assert r.returncode == 0, r.stderr[-900:]
    os.remove(raw)


def hall(size, tone, channel):
    """The bench page's reverb, sample for sample (ring() in docs/music/level-2/lead-bench.html, at 44.1 kHz): noise
    from a fixed seed, falling 60 dB over `size` seconds after a 12 ms gap, its top rolled off at a pitch set by
    `tone`, scaled so it adds as much sound as it is given."""
    def imul(a, b):
        return (a * b) & 0xFFFFFFFF
    n, gap = math.ceil(SR * (size * 1.1 + 0.012)), round(SR * 0.012)
    keep = math.exp(-2 * math.pi * 1500 * 8 ** tone / SR)
    x = array.array('f', bytes(4 * n))
    seed, low, total = (20261219 + channel * 7919) & 0xFFFFFFFF, 0.0, 0.0
    for i in range(gap, n):
        seed = (seed + 0x6D2B79F5) & 0xFFFFFFFF
        r = imul(seed ^ (seed >> 15), 1 | seed)
        r = ((r + imul(r ^ (r >> 7), 61 | r)) & 0xFFFFFFFF) ^ r
        noise = (r ^ (r >> 14)) / 2147483648 - 1
        low = noise + (low - noise) * keep
        x[i] = low * math.exp(-6.908 * (i - gap) / (SR * size))
        total += x[i] * x[i]
    k = 1 / math.sqrt(total or 1)
    return array.array('f', (v * k for v in x))


LEAD_IN = 0.25   # the synth's file starts this long before its first note
RING = 8         # beats kept after the phrase for what rings on, as on the bench page


def take(work):
    """The synth's file from the take: the frozen track's two channels halved and added, at the bench page's gain
    and Drew's level, with the page's reverb beside it. Returns where in the song it starts and how long it is."""
    edit = json.load(open(f'{HERE}/synth-edit.json'))
    pick = json.load(open(f'{HERE}/synth-pick.json'))
    beat = 60 / edit['tempo']
    length = (edit['bars'] * 4 + RING) * beat
    gain = pick['gain'] + 20 * math.log10(pick['level'])
    rev = pick['reverb']
    ir = f'{work}/hall.f32'
    left, right = hall(rev['size'], rev['tone'], 0), hall(rev['size'], rev['tone'], 1)
    with open(ir, 'wb') as f:
        array.array('f', (v for pair in zip(left, right) for v in pair)).tofile(f)
    dry = (f'[0:a]atrim=duration={length:.5f},aresample={SR},pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1,volume={gain:.3f}dB,'
           f'apad=whole_dur={length:.5f},asplit[d][s]')
    graph = (f'{dry};[s][1:a]afir=dry=1:wet=1:gtype=-1:irnorm=-1:irgain=1,volume={rev["amount"]}[w];'
             f'[d][w]amix=inputs=2:normalize=0,afade=t=out:st={length - 0.4:.4f}:d=0.4,adelay={LEAD_IN * 1000:.0f}:all=1[o]')
    r = run(['-i', freeze_file(edit['take']), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', ir, '-filter_complex', graph, '-map', '[o]', '-c:a', 'pcm_s24le', f'{work}/synth.wav'])
    assert r.returncode == 0, r.stderr[-900:]
    os.remove(ir)
    return seconds(edit['startBeat']) - LEAD_IN, LEAD_IN + length


def encode(wav, name, rate):
    out = f'{OUT}/{name}.m4a'
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', str(rate), '-q', '127', wav, out], check=True)
    loud, peak = measure(out)
    print(f'{name:6s} {loud:6.1f} LUFS  peak {peak:5.1f} dBFS  {os.path.getsize(out) // 1024:5d} KB')


def main():
    os.makedirs(OUT, exist_ok=True)
    work = f'{HERE}/exports/game'
    os.makedirs(work, exist_ok=True)
    if ONLY == {'synth'}:
        start, length = take(work)
        encode(f'{work}/synth.wav', 'synth', 128000)
        sheet = json.load(open(f'{OUT}/song.json'))
        json.dump(dict(sheet, synthAt=round(start, 4), synthSeconds=round(length, 4)), open(f'{OUT}/song.json', 'w'))
        shutil.rmtree(work)
        return
    assert not ONLY, f'only `synth` can be cut alone, not {sorted(ONLY)}'
    fx = f'{work}/fx.wav'
    make_weather.write_wav(fx, make_weather.render(SONG, SONG['parts']['wind'], SONG['parts']['riser'], 0, LENGTH))
    gain = lambda name, more=0.0: f'volume={FADER[name] + more:.2f}dB'  # noqa: E731
    mix([(freeze_file(n), gain(n)) for n in BAND] + [(fx, gain('Synth: wind and risers'))], f'{work}/band.wav', 2)
    stalk = seconds(SONG['sections'][1]['at']) - 0.01
    hush = f",volume='if(lt(t,{stalk:.4f}),{HUSH},1)':eval=frame"
    mix([(freeze_file(n), gain(n, LEAD_UP) + hush) for n in ('Lead guitar: 5150 Fuzz', 'Twin guitar: 5150 Fuzz')], f'{work}/lead.wav', 2)
    squeal(f'{work}/lead.wav', f'{work}/wail-b.wav', 7)
    squeal(f'{work}/lead.wav', f'{work}/wail-e.wav', 12)
    patch_lead(f'{work}/lead.wav')
    start, length = take(work)
    encode(f'{work}/band.wav', 'band', 160000)
    encode(f'{work}/lead.wav', 'lead', 144000)
    encode(f'{work}/synth.wav', 'synth', 128000)
    encode(f'{work}/wail-b.wav', 'wail-b', 144000)
    encode(f'{work}/wail-e.wav', 'wail-e', 144000)
    json.dump({'script': SONG['script'], 'seconds': LENGTH, 'synthAt': round(start, 4), 'synthSeconds': round(length, 4)}, open(f'{OUT}/song.json', 'w'))
    for f in os.listdir(work):
        os.remove(f'{work}/{f}')
    os.rmdir(work)


if __name__ == '__main__':
    main()
