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
