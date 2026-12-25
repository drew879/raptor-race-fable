# The Gobi's desert, and a draft of its journal page (2026-12-17, overnight)

Drew asked for fun with the terrain, more variety in the obstacles ("when there are two exact same rocks right next to each other, it looks very programmed") and new art for the Field Journal. He was asleep, so these are the choices made and the questions he would have been asked.

## What was built

- **Obstacles** (`art/gobi.py`): eight to go round, four to jump, five to slide under. A shuffled bag keeps a kind from coming back within four rocks, and each is turned, sized, shifted and tinted a little differently.
- **The canyon** (`src/gobi/land.ts`): walls in level beds of rock, with blocks, ledges of sand, overhangs, cracks and streaks. Dunes and three ranks of buttes beyond.
- **Along the way** (`src/gobi/scenery.ts`): the Protoceratops's tracks, a giant's skeleton, an Oviraptor cousin on its nest, bushes, stones, pterosaurs, a shooting star at night. Only the lengths of trail in sight are drawn.

## Checked

Robot 320 of 320 with no bumps on both middle layouts. Clearances measured for every obstacle on the trail: jumps no higher than 0.38 m, slide roofs no lower than 0.62 m, rocks within their own lane, nothing else nearer than 1.36 m, walls no nearer than 2.6 m. About 280,000 to 350,000 triangles and 1.2 to 2.1 ms a frame on the Mac. **Not checked: a phone.**

## Assumptions

- Rocks stay taller than the runner, so a rock always means "go round" and a low bar always means "jump".
- The nesting animal is level 1's model repainted, standing in for Oviraptor.
- The pterosaurs are generic, far off and small.

## The journal page: a draft, not in the game

`art/journal/gobi-page-draft.png` is drawn from the game's own models (`sketch.js`, `gobi-page.js`) on the blank notebook page. No Higgsfield credits were spent: the account showed no unlimited models, and the rule is to give the cost first. The default image model was quoted at 0.75 credits a picture. The facts on it are from general knowledge and were **not looked up tonight**; check them before it ships.

## Questions for Drew

1. Journal page: use this drawn one, or use it as the layout for a painted one from Higgsfield (0.75 credits a picture)?
2. Are the obstacles mixed enough now?
3. Is the storm still readable with the new shapes?
4. Which three hidden finds for this level?

## The painted page (2026-12-25)

Drew chose "Paint it in Higgsfield". `art/journal/gobi-desert-page.png` (1530 x 2905) is the page: the default image model at 2K, 0.75 credits a picture, two pictures (1.5 credits). No unlimited image models were on his plan that day.

- **References sent:** the Jehol page for the style, the drawn draft for the layout, the home painting for the Velociraptor's look.
- **Picture 1** had every note spelled right, but its footprint had three toes under "only two toes!". **Picture 2** was picture 1 sent back with that one correction; the model changed the footprint and nothing else.
- **The foot of the page is ours:** the model paints 9:16 and would not move the notes up, so 185 px of blank paper were added above the bottom edge (a mirrored band of its own paper, with ffmpeg) to bring it to the Jehol page's shape. The notes end at 82% of the page, so this page's finds row has to sit a little lower than Jehol's 80.5%.
- **The words on it, checked the same day:** found at the Flaming Cliffs in 1923 (named in 1924); feathers known from the bumps on an arm bone (2007); it could not fly; the Fighting Dinosaurs were found in 1971, and whether they were fighting is still argued, so the page asks; "speedy thief" is a loose reading of the name ("swift robber"); "turkey-sized" is the usual comparison (some sources say wolf-sized by weight). Two-toed raptor tracks are known from China and elsewhere, not from Velociraptor itself.
- The prompt is in `docs/ux/image-prompts.md`.
