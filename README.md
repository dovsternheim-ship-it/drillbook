# Drillbook

Upload any workout plan (a PDF, a Word file, text, or photos of a printed or handwritten sheet) and Drillbook turns it into a guided session with the exact sets, reps, timers and rest from the sheet. An animated 3D coach shows how to do every exercise.

**Open the app:** https://dovsternheim-ship-it.github.io/drillbook/
On Android, open it in Chrome and choose *Add to Home screen* (or *Install app*). It then opens like any other app and works offline.

## How it works
- **Reading plans.** PDFs, Word files and text are read on the device. Printed photos are read on the device too. Inside Claude, photos and handwriting are read by Claude, which is better with handwriting.
- **Matching.** Each line is matched to one of 325 exercises and stretches. If nothing fits, the movement is put together from the written steps, and it can be changed by hand.
- **Coach.** A skinned human body. Each exercise is written as key positions with contacts (this foot stays here, these hands hold the bar). A whole-body solver finds the joint angles within human joint limits, keeps the balance, and keeps the body off the floor and out of itself. The result is baked into `assets/clips.bin`, so a phone only plays it back.
- **Storage.** Routines stay on the device.

## Layout
- `index.html`, `app.*.js`, `sw.js`, `manifest.webmanifest`, `assets/`, `icons/`, `vendor/`: the built site, served by GitHub Pages
- `src/app/`: the app (reading, matching, library, player); `src/shell/`: page, styles, service worker
- `src/lib/`: the exercises; `src/motion/`: body, solver, playback, drawing
- `tools/`: build scripts; `test/`: tests; `dev/`: helpers to look at a movement

## Build
```
npm ci
npm run bake            # after a change in src/lib or src/motion (about 25 s)
node tools/thumbs.mjs   # after the same changes: library pictures
npm run build           # writes the site to the repository root
npm test
npm run e2e             # opens the built app in Chromium; needs Playwright
```
`node tools/build_claude.mjs <folder>` builds the copy that runs inside Claude. `tools/character/` builds the body from the MakeHuman files.

## Credits
Body, clothes and hair: MakeHuman (CC0). Libraries: three.js (MIT), pdf.js (Apache-2.0), mammoth.js (BSD-2-Clause), Tesseract.js (Apache-2.0).
