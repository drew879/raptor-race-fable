# Video for the openings and endings

Started 2026-12-25. Nothing in the game has changed yet.

## The idea (Drew, 2026-12-25)

Level 1 is more interesting than level 2 because it has a setup (the egg tips out of the nest) and a payoff (the catch and the hatching). But "the quality of the 3D animation feels really basic and kind of makes the game feel a lot less professional." His idea: play those moments as video. The opening ends on the frame the game begins on, so it reads as one shot. The level ends at the pounce, and one of two clips plays: the catch and a much better hatching, or the egg going over the cliff with the raptor looking down after it. The clips keep the game's visual elements: "more polished and professional looking", not photorealistic.

## What was agreed

- **Generated video (Higgsfield), not a Blender render.** The weak part is the motion, which is animated by code, and a Blender render would keep that motion.
- **Every level gets three slots:** an opening, a win and a loss. Level 2 has none of these yet.
- **First test: the hatching.** It ends on the results screen, so it has one seam. The opening is the hardest (its last frame must match the game's first) and comes second.
- **The miss:** the egg rolls off and the raptor looks down after it, as Drew described. Nothing shows where it ends up.
- **The clips use the game's chick and egg** (slate chick, turquoise egg), because a clip cuts straight from the game. The painted chick on the results screen is brown and gold in a speckled egg; that mismatch is older than this work and still stands.
- **Money:** up to 150 credits on 480p drafts (54 used by the three below). **Ask Drew before any 1080p final.** He will probably want to see a 480p draft playing in the game before that.

## What it costs (checked 2026-12-25)

- Nothing is unlimited on his plan through the connector (`unlim.available` is false). Balance was 2,214 credits.
- A still on the default image model (it resolved to `nano_banana_3`), 9:16 at 2K: 0.75 credits.
- A 6 second 9:16 clip with no sound: 18 credits as a 480p draft on `seedance_2_5` (a draft can be finished later from its job id), 42 at 720p and 96 at 1080p on the default video model (`seedance_2_6`). Both take a start picture and an end picture in `omni_reference` mode.
- The video models' tallest shape is 9:16. The phone is about 9:19.5, so a clip that covers the screen loses about a tenth of its width on each side. Keep what matters in the middle four fifths.

## The look (picked 2026-12-25)

Two stills of the chick just out of the egg were made from a real frame of the game: A, the game's look polished, and B, painted in ink and watercolor like the journal page. Drew: "A is much closer than B, but I still think the black outlines are a bit too prominent. Can we soften those even more? The game uses very little outlines." Two more versions of A followed, with soft colored outlines and with none. **He picked the one with no outlines:** flat, soft color and soft shading, shapes separated by color and light.

- The approved still, with the parent's legs put back to tan: job `34ced16a-f97b-4edf-adfd-ac30b3144ab8`. **Send it as a reference with every new frame**, for the look and for the two animals.
- The prompts are in `docs/ux/image-prompts.md`. The page he picked from: https://claude.ai/artifact/6KNcvoGy1xUhuPeNKkWPhN (private; its files are in `docs/ux/cutscene-options/page/`).
- A request that changes one picture (`use_case: edit`) goes to another image model at 1.5 credits. A new picture from references is 0.75.

## Where each clip takes over (Drew, 2026-12-25)

- **Win: everything after the pounce.** "Right now the moment after the pounce it looks poor: when the raptor retrieves the egg, it's strangely just floating off the end of its beak."
- **Miss: everything after the egg rolls off the cliff.** He wondered whether the clip could show the egg going over, and saw the trouble: the raptor can be in any of three lanes.

What the code says: the dive's camera is fixed beside the cliff edge (`catchCam`) and the raptor comes down wherever the egg is, so the catch is the same picture every time. The miss depends on the lane: the camera stays behind the raptor and watches the egg go.

So, agreed with him:

- **Win, two shots with a cut.** The game plays the dive and the impact. As the dust comes up it dissolves to shot 1, which starts on the game's own catch view with the egg hugged against the raptor's chest; it gathers the egg in and rests its head on it. Cut to shot 2, the hatching, back from the edge. Then the results.
- **Miss, from below.** The game shows the egg go over. 0.8 s later (the egg is 1.7 m below the lip by then) the clip takes over, seen from out in the air below the lip: the egg falls away into the mist and the raptor's head and neck hang over the edge, watching it all the way down. Only its head and neck show, so the lane never appears. Drew: "I want to tell a bit of story with the raptor's head. It doesn't look 'sad' exactly, but I want it to read clearly that the raptor saw it go over the edge."

## The first drafts (480p, `seedance_2_5`, no sound)

| Clip | Length | First frame | Draft job | Credits |
| --- | --- | --- | --- | --- |
| Win, shot 1: the catch | 5 s | `63719d48-ed53-4ac8-9091-0d162797cee1` | `db609a18-254e-41c0-bc2b-3da495ff5fca` | 15 |
| Win, shot 2: the hatching | 8 s | `26eedc97-5242-4bbf-994a-4e036bea9236`, ending on `34ced16a-…` | `ac9e17c2-817e-4da6-8b3a-25a714ba6cb5` | 24 |
| Miss | 5 s | `1b23f19c-7981-4e4a-a1b5-0c67b8bcdf59` | `42b1088e-a7c9-4691-8212-132aa448b59c` | 15 |

Drew on shot 2: "Good, keep going." A draft is finished at 1080p from its job id (`draft_job_id`). **Ask him first.** Quoted 2026-12-25: 128 credits for the 8 second shot and 80 for each 5 second one, 288 for all three.

Known and left for the finals: the game's egg has a bold zigzag crack all through the chase, shot 1's egg has a thin one, and shot 2's egg starts smooth and then cracks.

## Second drafts: looser, and the win from the reverse angle (2026-12-25)

Drew played the first drafts in the installed app. "Both felt more zoomed in than I expected." The miss "is fine I think". The win "isn't quite a match cut, so it looks off", and he wondered whether the clip should show a different angle, or the game should stop swinging its camera at the pounce.

- **Why it looked zoomed in:** the clips are 9:16 and his phone is about 9:19.5, so filling the screen scales a clip up about 1.22 times and cuts about 9% off each side. Every first frame is now made with the camera pulled back about a third, and the animals inside the middle two thirds of the width.
- **The win no longer tries to match the game's picture.** The game keeps its side-on pounce. At the moment of the catch it cuts (no dissolve) to the reverse angle: out past the edge, looking back at the raptor head-on with the egg in its arms. A near match reads as a mistake and a new angle reads as a cut. The other way, the game's camera staying behind the raptor, needs `src/game/run.ts` and was set aside.
- `src/app/clip.ts`: a clip comes in on a cut and goes out on a fade.

| Clip | First frame | Draft job |
| --- | --- | --- |
| Win, shot 1: the catch, head-on | `243e936e-ef2a-4dbe-99f3-ec6d47a9d5dd` | `37cf4fca-37d6-4798-bebb-48a954e076b7` |
| Win, shot 2: the hatching | `ec74d1f3-3edb-4a72-a8f1-ccd836878589`, ending on `43172ccc-cd14-4f3c-b314-54d29fb0c39e` | `5eff4d46-e692-4fde-9d4c-7d30ffed373b` |
| Miss | `51dc54eb-c18d-4007-8905-4cbdb416c41e` | `dfbc3eac-e9f3-4349-882d-fd83f6b8d468` |

The looser frames of the hatching and the miss are edits of the first ones ("the same scene seen from further back... about three quarters of the size they are now"), so the look and the animals carried over. The hatching's egg now starts with the thin crack the game's egg has. Known: behind the raptor in the head-on catch there is valley where the trail and forest would be.

How they came out, judged from still frames: the animals hold their shapes and colors, the camera stays put, and everything that matters is clear of the phone's crop. In the catch the head barely lifts, and most of the action comes in the last second and a half: it draws the egg in, rests its beak on it and shuts its eyes. The egg looks slightly off the ground as it is drawn back. In the hatching the crack already crosses the egg at the start and widens little until the cap comes off at about 4 seconds. The chick rises and looks up, and the parent hardly lowers its head. In the miss the egg is gone into the mist by 2 seconds and the beak closes. The head hardly tilts, the eye stays nearly shut for much of the last second and a half, and a stray pebble drops from beside the beak near the end.

Spent by the end of this round: about 123 credits in all, 108 of them on six drafts (of the 150 allowed for drafts).

## Third draft of the win: the egg hatches in its arms (2026-12-25)

Drew, on the second draft: "Now the successful one just feels really disjointed. It shows the raptor hugging the egg, and then all of a sudden the egg is sitting up. It doesn't need to be continuous, but it should fit together better." Offered three fixes, he chose: "Hatch in its arms so it feels more continuous and cinematic."

- The catch shot is the second draft's, unchanged. The hatching is new: it opens on the pose the catch shot ends in (the raptor lying curled round the egg, beak resting on it, eyes closed), seen from a low three-quarter angle a little back from the lip. The egg jolts, the parent's eye opens and its head lifts, the upper end breaks, and the chick comes out in its arms.
- First frame `2fe65918-95a2-401c-8ade-30bc1b766c87` (made with the head-on catch frame and the approved still attached), last frame `08510fd0-be00-445c-aa96-436e518256bc` (an edit of the first), draft job `6d181cb5-97b9-4b6e-b5b3-fdbec5d16ccd`. About 26 credits.
- **The upright-egg hatching (the still Drew first approved, and its two drafts) is set aside.** The look it settled still stands.
- The sound cues on the win clip (`WIN_CLIP` in `src/game/run.ts`) were retimed to this draft from its frames. Nobody has heard them against it.

The draft follows the beats in order. The parent stays in shape and color, the camera holds still, and no extra animals appear. The jolts are small and come at about 0.5, 2.0 and 3.25 seconds into the shot. The cap falls at 4.5, the chick is up out of the shell by 5, and it looks up at its parent at 6.5 as the beak comes down. One flaw: between about 3.5 and 4.5 seconds the egg swells and turns from lying on its side to nearly upright in the raptor's arms, with nothing pushing it. The fallen cap also changes shape a little as it lands. The last second is almost still.

Spent by the end of this round: about 149 credits in all, 132 of them on seven drafts (of the 150 allowed for drafts).

## The win as one shot, on two models (2026-12-25)

Drew, on the third draft: "It's quite a jarring cut from the first angle to the second angle on the successful animation. Let's just try this as a single shot, even if that means doing another generation. And yes, the swell is quite weird." He also asked whether other models were worth trying: "I've heard Kling is quite good at animated generations, and I believe it's cheaper than Seedance."

- **The win is now one locked shot of 10 seconds**, head-on from past the edge (his pick over the three-quarter view): the raptor hugs the egg and catches its breath, the egg jolts, its top breaks, and the chick comes out in its arms. The prompt says outright that the egg keeps its size, shape and place.
- First frame `243e936e-ef2a-4dbe-99f3-ec6d47a9d5dd` (the head-on catch frame), last frame `950c7f42-7e0c-4ba0-8f1a-d2f5d328d93b` (an edit of it with the chick out).
- **Prices for a 10 second 480p draft, quoted the same day:** `kling_4_5_preview` 10 credits, `seedance_2_5` 30. Kling 4.5 takes a first and a last frame, and runs from 3 to 45 seconds. Its 1080p finish has not been priced.
- He asked for both, side by side: Kling job `3da6f9ed-dc66-4f51-9dcf-5116dea52f8f`, Seedance job `aa740a79-3db7-43c0-9b21-a2baf301cf25`. Both are on the page as A and B.

Kling holds one shot from start to end and follows every beat in order. The egg keeps its size, shape and place. It runs a little late: the jolts start at 3.2 seconds and the top comes off at 6.3. The falling cap blurs for a few frames, and the yellow leaf in front fades away in the first two seconds. Seedance follows the same beats, and its egg is steady against the raptor. At 2.1 seconds it cuts to a much closer framing and stays there, so everything on screen nearly doubles in size at once. That is the jump Drew asked to lose. Both clips keep thin dark outlines on the animals, and the first frame has them too.

The game has Kling's clip, because it is the only one of the two that is a single shot, and `WIN_CLIP` in `src/game/run.ts` was retimed to it from its frames.

The two-shot versions of the win are set aside. Spent by the end of this round: about 191 credits in all, 172 of them on nine drafts. Drew allowed 150 for drafts and then said to go on.

## Drew's pick, a grade, and Kling again (2026-12-25)

Drew, after playing the Kling single shot in the game and seeing both on the page: the win works as one shot, "yes, Seedance"; the pacing is fine; "Seedance was better but let's keep testing both"; and "try another Kling draft". On the endings in the game: "the miss is acceptable but the success is still quite bad. It also feels kind of glitchy as you enter that last open area, like the egg glitches before the pounce or something. Let's get the clips right and then figure it out." On the look: "hopefully we can edit both clips a bit in post to make them blend into the game aesthetic better. Aside from being 480p and therefore a bit grainy, the colors and temperature feel a bit off too."

Side by side, the difference was framing. Seedance jumped in close at 2 seconds, so the faces and the chick can be read. Kling held the wide framing, made loose for the phone's crop, where both animals are small. **Lesson: the hatching needs a close framing. Loose framing suits the catch and the miss, not the faces.**

**In the game now:** the Seedance clip, graded, as `public/clips/l1-win.mp4`. The sounds were retimed to it from its frames: `const WIN_CLIP = { taps: [2.4, 3.7, 4.6], pop: 5.1, peeps: [6.3, 8.0] };`. The first two taps are jolts of the whole egg. The third is the crack spreading.

**The grade.** Average colors (red, green, blue) at 1 second into the win clip, against the game's catch frame (`catch-1-caught.jpg`):

| Band | Game | Clip before | Clip after |
| --- | --- | --- | --- |
| Sky, top 8% | 176 174 145 | 237 220 193 | 225 214 174 |
| Ridges, 12% to 22% | 93 138 135 | 192 202 195 | 174 196 176 |
| Ridges, a clean patch (21% to 26%, left quarter) | 93 138 135 | 114 143 140 | 87 133 130 |
| Bare ground | 189 135 72 | 194 141 91 | 183 128 59 |

The 12% to 22% band in the clip is part sky and mist, so the clean patch is the fair one to compare. The game's sky is darker partly because the game darkens its corners. The clip's pink cast is gone, the ridges are the game's teal and the ground is close to its ochre. This was the middle of three grades. The gentle one left the ridges grey, and the strong one pushed the ground to orange and the feathers too blue. The miss clip has the same grade.

The upscale, the light sharpen and the light grain were all kept: at full size the edges of the eyes, feathers and shell are cleaner, with no halos. The filter chain, the same for both clips:

```text
format=gbrp,eq=saturation=1.22:gamma=0.90,curves=r='0/0 0.45/0.44 1/0.98':b='0/0 0.35/0.35 0.58/0.60 1/0.84',scale=1080:1920:flags=lanczos,unsharp=5:5:0.5,noise=alls=4:allf=t,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1
```

Encoded with `-an -c:v libx264 -profile:v high -pix_fmt yuv420p -r 24 -movflags +faststart` and bt709 color tags, at `-crf 22` for the win (2.8 MB; 20 came to 6.5 MB) and `-crf 20` for the miss (3.4 MB).

**Kling, second try:** the same shot with a slow push-in, from wide to close. First frame `243e936e-ef2a-4dbe-99f3-ec6d47a9d5dd`, last frame `36dab5d0-a4e2-41f9-bdfc-d6118654908e` (a 60% crop of `950c7f42-7e0c-4ba0-8f1a-d2f5d328d93b`), job `a55cea1b-4a3c-43fb-a475-14e5abd8a75d`. It is one shot with no cut, and the camera comes in smoothly. It starts slowly, so the view is only properly close from about 5 seconds. The beats come in order, and the egg keeps its shape and place. The faces and the chick read well by the end. Two flaws: the chick shows an orange beak inside the shell that turns grey as it comes out, between about 5 and 6 seconds, and the yellow leaf in front vanishes when the cap lands on it. It is on the page, ungraded, and not in the game.

Open, in the game itself and not in the clips: the glitch Drew saw with the egg as the runner enters the last open area, on the rebuilt level 1. Spent by the end of this round: about 201 credits in all.

## In the game, as a test

- `src/app/clip.ts`: a clip is fetched whole when the level loads and played from memory, so it starts at once (and the iPhone's need for byte ranges never comes up). It is silent; the game's sounds play over it.
- `src/game/run.ts`: with `?clips` on the link, the win clip (`public/clips/l1-win.mp4`, the two shots joined) fades in over the catch and the results come up when it ends; the miss clip (`public/clips/l1-miss.mp4`) takes over `MISS_CUT` seconds after the egg goes over, and the try-again sheet comes up when it ends. The taps, the crack and the peeps are on the win clip's cues (`WIN_CLIP`). Without `?clips` nothing has changed.
- `?end` starts a run 95 m from the cliff, for a quick look at either ending.
- The links: `?clips&end` (home, then PLAY; if level 2 is open, LEVELS and Jehol Forest), or `?clips` for the whole level.
- **In the installed app (Drew plays from the Home Screen, which can't be given a link and keeps its own storage):** two rows in Settings, "Test: ending clips" and "Test: jump to end", kept on the phone (`src/app/tests.ts`). A switch that is on is written onto the address at startup (`applyTests` in `src/main.ts`), so the run reads `?clips` and `?end` as if a link carried them. Switching one starts the app again.
- The clips are joined and made ready for the web with ffmpeg (`-c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart`, no sound).

## Frames from the game

`docs/ux/cutscene-options/frames/` has three frames at 880 x 1912 (the phone's shape at 2x): the catch, the two of them settled before the hatching, and the chick out. How they were taken, sound off (`localStorage['rr-sound1'] = '0'`):

1. Open `http://localhost:5173/?nopause=1&clean=1&nolose` at 440 x 956.
2. Stop the loop (`rr.renderer.setAnimationLoop(null)`), then `rrGame.tryAgain(rrGame.END_S - 95)` to start 95 m from the end.
3. Step with `rr.view.update(t, rr.renderer)` at 1/60 s until `rrGame.st.end` reaches the stage wanted (`rrGame.END`), call `rr.post.render(rr.view.scene, rr.view.camera)`, and read the canvas with `toBlob` in the same task.

## Things to keep in mind

- **Sharing the folder with the level 1 rebuild (agreed with Drew 2026-12-25):** while that session has uncommitted work in `src/game/run.ts`, `src/game/course.ts` or `src/audio/sound.ts`, this work does not edit or commit them: a commit by file name would publish its half-done changes. It was sent a note listing the clip hooks in `run.ts` so they survive the rebuild. **The swap happened on 2026-12-25 (build 133):** the normal link now runs the rebuilt level 1 and the old one is behind `?old`. The clips no longer try to match the game's picture (the win cuts to a head-on view from past the edge, the miss is seen from below the lip), so the new cliff's different background behind the catch needs no new capture. The rebuild session reports the last shelf, `catchCam` and the clip hooks unchanged. **Not yet run by this work on the new level:** that the win and the miss still take over at the right moments (`?end&clips`).

- **Level 1 is being rebuilt on its song in another session** (see NOTES, "Level 1, rebuilt on its song"). The course may change, so the handoff frames at the nest and the cliff should be captured again once that lands.
- A silent clip plays inline on the iPhone without a tap, and the game's own sound plays over it. The cracks and peeps get timed to the finished clip.
- A cut that matches to the pixel is unlikely: video compression shifts colors a little. Plan on a dissolve of about a third of a second with the music running through.
- The handoff out of the game: the dive already ends on a fixed camera and pose (`END.caught`), and the puff of dust at the catch can cover the cut.

## The clips' prompts (first drafts)

Each clip starts from a still made first (0.75 credits, default image model, 9:16, 2K), with the approved still attached for the look and the animals. The stills' prompts say where the camera is, what shows, and end with "no outlines, no text, no border. Fully feathered like a bird: no scaly skin, no teeth."

- **Catch frame** (also sent: the game's catch frame, for its camera and layout): the game's low side view at the lip, the raptor flat on its belly in the lower left facing right, "both feathered arms are wrapped round the egg, hugging it tight against its throat and chest", the egg on its side with one thin zigzag crack, dust low over the ground, the fern leaning in from the lower right.
- **Miss frame**: "out in the air just beyond the cliff and a little below its lip, looking back and up at the edge"; the lip a third of the way down the frame; only the head and neck over it, "its eye is wide and fixed on the egg, its beak is slightly open, and the feathers on its head are raised in alarm"; the egg in mid-air in the lower half; mist and treetops at the bottom.
- **Hatching frames**: the approved still as the last frame, and an edit of it with the egg whole and no chick as the first.

Every video prompt opens with "One continuous shot, N seconds, with a locked-off camera: the camera does not move, zoom or cut", gives the action in timed beats, and closes with "Keep the look of the first frame exactly: flat, soft color, soft shading. The animal keeps the same shape, colors and feather patterns throughout. Natural, weighty animal movement, like a real bird. No morphing, no second animal, no text." The beats:

- **Catch, 5 s:** 0 to 1.5 it lies still hugging the egg, eyes wide, chest heaving, the dust settles, a pebble tips over the edge. 1.5 to 3.5 it lifts its head, looks down at the egg, blinks, and draws the egg back from the edge against its chest. 3.5 to 5 it rests its beak and cheek on the egg, eyes half closing.
- **Hatching, 8 s:** 0 to 2 the egg rocks twice from taps inside, the parent tilts its head and leans in. 2 to 4 a crack zigzags round the top. 4 to 5.5 the cap lifts, tips off and rocks to a stop. 5.5 to 8 the chick's head and shoulders rise, it blinks, looks up at its parent and chirps, and the parent lowers its head to it.
- **Miss, 5 s** ("Gentle, a little funny, never frightening"): 0 to 2 the egg tumbles down and away into the mist with a few pebbles, the head and wide eye following it down. 2 to 3.5 it holds still, staring at the spot, slowly closes its beak, blinks twice. 3.5 to 5 it tilts its head, the raised feathers sinking flat. "The egg never breaks and never comes back."

How they came out: all three follow their beats and the animals hold their shapes and colors. In the miss the head stays in one pose more than asked; the story is carried by the beak closing and the stare. The miss took about 13 minutes to render where the others took 3 or 4.

Spent on all of this by the end of 2026-12-25: 63 credits (54 on the three drafts, 9 on stills).
