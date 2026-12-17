# Level 2: the stalk, the Protoceratops and the two animals

Written the night of 2026-12-17, while Drew slept. He said to go ahead step by step until both animals
are modeled, and to log the questions he would have been asked and the assumptions made. So everything
here is **my proposal, not his decision**, until he says so.

## The story in one line
A Velociraptor creeps up on a grazing Protoceratops at sunset. It bolts, through a dust storm and down
into a red canyon, and the chase ends in a pounce that becomes the most famous fossil in the Gobi.

## What is true, and what it gives us
- The two really are found together. In 1971 a Polish-Mongolian team found a Velociraptor and a
  Protoceratops locked in a fight, buried where they fell: the "Fighting Dinosaurs". The raptor's claw is
  at the other's neck, and its arm is in the Protoceratops's beak. Whether they were really fighting is
  still argued about, so the journal page should say "many scientists think".
- Nobody knows either animal's colors.
- Protoceratops had no horns: a beak, a bump over the nose, wide cheeks and a short thick frill.

## Three ways the stalk could play (the song and its eight bars stay as they are)
The stalk has three short lines of amber with a pause after each, and then the drums build.

**A. It looks up (my pick).** The Protoceratops grazes far ahead and gets closer with every line. In each
pause it lifts its head and looks round. The runner moves low, head down, tail flat. The amber leads
from one bit of cover to the next, so being on the amber is being hidden. In the last bar it sees you,
and it bolts on the first beat of the sprint.
- Why: it fits the pauses that are already in the song, needs no new control, and gives the slow pace a
  reason. Nothing can go wrong in a way that stops the song.
- What being seen costs: it starts with a longer lead. It closes again by the canyon.

**B. Freeze.** When it looks up, don't touch the screen; a swipe gives you away. Tense, and a six-year-old
would love it, but the song has no amber there to reward, and it is a rule used nowhere else.

**C. Skip ahead.** Cut the stalk to four bars. The song would have to change, and it is settled.

## How it behaves after that
| Section | Lead | What it does |
|---|---|---|
| Stalk | 110 m down to 14 | Grazes; looks up in each pause |
| First sprint | 11 to 14 m | Bolts, tail up, looking back now and then |
| Sandstorm | 15 to 17 m | Only a shape in the dust; the amber is what you follow |
| Canyon | 9 to 13 m | Swings from side to side, tiring |
| Last run | 10 m down to 1 | You close in all the way to the pounce |

- It is drawn ahead of the runner the way level 1's egg is. It keeps out of the lane the amber is in, so
  it never hides the way.
- The lead follows the song, not how well you play, so it is always there on the last beat. Playing well
  decides how the pounce ends (the three titles already on the end sheet).
- **The pounce** is a leap and a landing in a burst of sand, never blood. The last picture holds, and the
  journal page shows the two as they were found.

## The animals
**Velociraptor mongoliensis.** Colors from Drew's own icon and home painting: cream with rust bands, a
dark mask through an amber eye, a bare scaled snout, a crest that stands up, layered wings, a long banded
tail. From the fossils: about 2 m long and half a meter at the hip, a 23 to 25 cm skull with an upturned
snout, three clawed fingers, a stiff tail, two toes on the ground and the third held up with its curved
claw.

**Protoceratops andrewsi.** About 2 m long, low and heavy, on four legs. Scaly. Colors are mine: dusty
blue-green above and pale below, against the red canyon and the sand; a warm frill with two dark spots
like eyes, because the back of it is what the player sees for most of the level.

## What was built that night
- **The Velociraptor** (`art/velociraptor.py`, 37,500 triangles, 26 bones) is level 2's runner now. Its own
  movements are in `src/hero/raptor.ts`, on top of level 1's rig: a low creep, a stiff tail that swings from
  its root, a claw that stays off the ground, the last leap, and standing over the catch with wings spread,
  as a hawk does.
- **The Protoceratops** (`art/protoceratops.py`, 42,200 triangles, 24 bones), posed by `src/hero/proto.ts`:
  stand, graze, look up, walk, gallop, hop, duck, rear back, go down. Each foot is given a path over the
  ground and the leg is bent to reach it, so planted feet don't slide.
- **How it behaves** is `src/gobi/quarry.ts`: stalk option A and the table above, with the leads shortened to
  7 to 11 m after seeing it on a phone-sized screen (at 13 m it was too small to enjoy).
- **The look:** rounded scales worked out from where the skin is on the animal (`SCALES` in `paint.ts`), and
  feathers and frill thin enough for the sun to shine through (`feather_lit`, `skin_lit`). Level 1 uses none
  of it.
- **A page to look at them:** `?mode=close&level=2`. Spin, zoom, six poses each, three lights.
- **On the pause sheet:** Protoceratops on or off.

The page made for his morning, with clips and these questions to tap through (private): https://claude.ai/artifact/ATtiK6f86EPi51LkvtgWfJ

## Questions for Drew, and what was assumed
| # | Question | Assumed for now |
|---|---|---|
| 1 | Which stalk: it looks up, freeze, or skip ahead? | It looks up, in each pause of the tune |
| 2 | Is the stalk's pace all right now that there is something to creep up on? | Left alone: 6.8 m a second |
| 3 | Should being off the amber get you seen? | No. It always sees you in the last bar |
| 4 | Does it run ahead of you the whole way, like the egg? | Yes, 7 to 11 m ahead, closing in at the end |
| 5 | It keeps out of the amber's lane, but crosses it when rocks leave it nowhere else (8 of 81 seconds). All right? | Yes |
| 6 | How should the pounce end for Aidan? | The raptor lands on its back, wings spread, in a puff of sand. Nothing is hurt on screen |
| 7 | When does the pounce land? | With 90% of the amber and the last jump made. Otherwise it gallops away |
| 8 | What should it do at logs and arches? | Hop the logs, duck the arches. Its frill clips the arch a little; the desert's own obstacles should settle it |
| 9 | Protoceratops colors | Blue-green and cream, with a warm, eye-spotted frill |
| 10 | Is the Velociraptor as you drew it? | Matched to the icon and the home painting |
| 11 | Sounds for either animal? | None made |
| 12 | Did the look of the sections, the obstacles and the finds have to be settled first? | Left for Drew: those are choices, and he asked for the two animals by morning |

## Not done
- The desert's own obstacles, the canyon's real rock, the three finds, the journal page and the results screen.
- Nobody has played it on a phone with the animals in it.
