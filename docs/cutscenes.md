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
- **Money:** up to 150 credits on 480p drafts. **Ask Drew before any 1080p final.** He will probably want to see a 480p draft playing in the game before that.

## What it costs (checked 2026-12-25)

- Nothing is unlimited on his plan through the connector (`unlim.available` is false). Balance was 2,214 credits.
- A still on the default image model (it resolved to `nano_banana_3`), 9:16 at 2K: 0.75 credits.
- A 6 second 9:16 clip with no sound: 18 credits as a 480p draft on `seedance_2_5` (a draft can be finished later from its job id), 42 at 720p and 96 at 1080p on the default video model (`seedance_2_6`). Both take a start picture and an end picture in `omni_reference` mode.
- The video models' tallest shape is 9:16. The phone is about 9:19.5, so a clip that covers the screen loses about a tenth of its width on each side. Keep what matters in the middle four fifths.

## The two looks (stills, 1.5 credits)

The same moment, the chick just out of the egg beside its parent on the spur, made twice from a real frame of the game:

- **A, the game's look polished:** flat color and ink outlines with the game's teal ridges and ochre ground. Job `30c2ca74-a51f-4638-9fe0-adb2d2229613`.
- **B, painted:** ink and watercolor like the journal page, which was sent as the style. Job `8d971712-7ddf-45a9-b50d-673f025119b1`.

The page Drew picks from: https://claude.ai/artifact/6KNcvoGy1xUhuPeNKkWPhN (private; its files are in `docs/ux/cutscene-options/page/`). The full-size pictures stay on Higgsfield under those job ids, which can be passed straight to a video request as its start picture. The prompts are in `docs/ux/image-prompts.md`.

**Waiting on:** his pick of A or B.

## Frames from the game

`docs/ux/cutscene-options/frames/` has three frames at 880 x 1912 (the phone's shape at 2x): the catch, the two of them settled before the hatching, and the chick out. How they were taken, sound off (`localStorage['rr-sound1'] = '0'`):

1. Open `http://localhost:5173/?nopause=1&clean=1&nolose` at 440 x 956.
2. Stop the loop (`rr.renderer.setAnimationLoop(null)`), then `rrGame.tryAgain(rrGame.END_S - 95)` to start 95 m from the end.
3. Step with `rr.view.update(t, rr.renderer)` at 1/60 s until `rrGame.st.end` reaches the stage wanted (`rrGame.END`), call `rr.post.render(rr.view.scene, rr.view.camera)`, and read the canvas with `toBlob` in the same task.

## Things to keep in mind

- **Level 1 is being rebuilt on its song in another session** (see NOTES, "Level 1, rebuilt on its song"). The course may change, so the handoff frames at the nest and the cliff should be captured again once that lands.
- A silent clip plays inline on the iPhone without a tap, and the game's own sound plays over it. The cracks and peeps get timed to the finished clip.
- A cut that matches to the pixel is unlikely: video compression shifts colors a little. Plan on a dissolve of about a third of a second with the music running through.
- The handoff out of the game: the dive already ends on a fixed camera and pose (`END.caught`), and the puff of dust at the catch can cover the cut.
