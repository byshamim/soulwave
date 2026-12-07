# Soulwave

*Discover. Liberate. Express.* — a private, local-first practice space for voice, mantra and guitar.
(Formerly *Inner Voice*; existing local data is migrated automatically on first launch.)

This is the **v0.3 prototype**: real-time pitch detection with note and cents display, a
**Listen & Repeat** lesson (hear a piano or guitar note, sing it back, get one measured correction,
and the next note adapts), a guitar tuner, a metronome, a local practice log with backup and
**restore**, and a **voice check-in** whose vocal safety gate pauses all vocal exercises when pain
or hoarseness is reported.

> Pitch results are verified with synthetic signals and browser tests only. They are **not yet
> validated on real recordings** (real voice, real guitar, iPhone). See
> [`docs/AUDIO_VALIDATION_REPORT.md`](docs/AUDIO_VALIDATION_REPORT.md).
 The 26-week journey and the eight modules are designed in the architecture document;
their educational content will be imported from the NotebookLM exercise database later.
Architecture, technology choices, schema, roadmap, testing strategy, limitations and costs are in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Run it

Needs Node.js 20.19 or newer. In a terminal:

```bash
npm ci               # install the exact dependency versions
npm run dev          # http://localhost:5173  (Mac)
npm test             # unit tests (158)
npm run typecheck    # TypeScript check
npm run build        # production build → dist/
npm run preview      # serve the production build (offline/PWA behaviour)
```

Add `?source=test` to the URL to use the built-in **test tone** instead of the microphone
(also selectable in Settings). Useful to check that everything works without singing.

### On the iPhone

The microphone needs HTTPS. Two options:

1. **Local network (quick test):** `npm run dev:https`, then open the `https://<your-mac-ip>:5173`
   address it prints in Safari on the iPhone, accept the self-signed certificate warning, allow the
   microphone. Mac and iPhone must be on the same Wi-Fi.
2. **Install as an app (recommended):** open the GitHub Pages address (below) in Safari →
   Share → *Add to Home Screen*. Installed, it works offline, needs no Mac or shared Wi-Fi,
   and Safari keeps its storage more reliably.

Each address keeps its own log: practice done on the local address does not appear on the
GitHub Pages one. Move it with *Export backup* / *Restore backup*.

### Publish (GitHub Pages: free, trusted HTTPS)

`.github/workflows/deploy.yml` runs the tests and the build on every push to `main` and publishes
`dist/` to `https://<github-user>.github.io/<repo>/`. One-time setup: push to a GitHub repository,
then *Settings → Pages → Source: GitHub Actions*. Free GitHub Pages needs a **public** repository,
so the source code and docs become public (your practice data does not: it never leaves the device).

Use headphones when playing reference tones while singing, so the microphone hears only you.

## Project layout

```
public/worklets/frame-tap.js   AudioWorklet: ring buffer → overlapping frames to main thread
src/safety/vocalSafety.ts      vocal safety gate (pain/hoarseness ⇒ all vocal exercises paused)
src/ui/VoiceCheckIn.tsx        voice check-in + pause notice
src/audio/engine.ts            AudioContext, microphone + iOS audio session, worklet graph, cached piano/guitar notes
src/audio/instruments/         piano and guitar synths (reference notes)
src/audio/testVoice.ts         synthetic test voice (test input and simulated student)
src/audio/pitch/detector.ts    loudness gate → MPM (Pitchy) → clarity & range gates  (voice / guitar)
src/audio/pitch/tracker.ts     onset/release, octave-leap guard, median smoothing
src/audio/pitch/stats.ts       session metrics (within ±20¢, steadiness, held-note range)
src/audio/metronome.ts         look-ahead scheduler (TickClock), tap tempo, click sounds
src/lesson/                    attempt analysis, feedback, adaptive levels, listen timing, log row, simulated student
src/music/notes.ts             note math, A4 reference, guitar strings
src/db/                        IndexedDB (Dexie) schema v3, legacy migration, log, check-ins, attempts, backup/restore
src/features/                  voice · lesson · tuner · metronome · log screens
docs/ARCHITECTURE.md           journey, 8 modules, content pipeline, schema, engine, safety, roadmap
docs/AUDIO_VALIDATION_REPORT.md what is validated (synthetic + browser) and what is not (real devices)
docs/VALIDATION_PLAN.md        accuracy and latency gates per capability
docs/FEASIBILITY_MATRIX.md     capability status (Shipped / Proven / Validate / Experimental)
docs/screenshots/              current interface (v0.3 in docs/screenshots/v0.3/)
```

## Vocal safety

Before singing, the Voice and Lesson screens ask how your voice feels. Choosing **Hoarse** or **Painful**
pauses every vocal exercise (no singing, humming, chanting or other voice work is offered) until
you report a comfortable voice again. Guitar and rhythm stay available. If this happens during a
session or lesson, listening stops immediately and the session is saved. New activities are treated
as vocal unless explicitly marked otherwise. This is a self-report rule, not a diagnosis.

## Privacy

No accounts, no servers, no analytics. Sound is analysed in the browser and never recorded or
uploaded. The log stores only times, summary numbers and your check-ins, on this device. *Export backup* in the
Log saves a JSON file you control; *Restore backup* reads it back (on this or another device),
checking it first and changing nothing if it is damaged. Lessons are saved after every attempt,
so closing the app mid-lesson keeps them.

When published, the website holds only the app's code. The host (GitHub Pages) serves files and,
like any web server, may log visitors' IP addresses; Soulwave itself sends nothing anywhere. The
production build sets a Content Security Policy that allows only same-origin code and connections,
and `no-referrer`.

## Licences

Third-party code shipped in the app and its licences: `public/third-party-licenses.txt`
(MIT and Apache-2.0; also served with the app). Reference sounds are synthesised in code; no
recordings, samples, fonts or images from others are included.

Soulwave's own code, design and documentation: **all rights reserved** (see `LICENSE`). The source
is public so it can be read and the app hosted; it is not licensed for reuse.

