# Soulwave — Libraries, Sound Assets, Licences and Costs

Version 1 · 2026-12-06. Rule: **no paid services without your approval.** Everything below is
free unless marked otherwise. Licence notes are a summary, not legal advice. Check each licence
text before you distribute the app to anyone else.

## 1. Libraries in use (v0.3.0)

| Package | Version | Licence | Role |
|---|---|---|---|
| react, react-dom | 19.3 | MIT | UI |
| pitchy | 4.1 | MIT | MPM pitch detection |
| dexie | 4.4 | Apache-2.0 | IndexedDB storage |
| vite, @vitejs/plugin-react, @vitejs/plugin-basic-ssl | 8.4 / 6.3 / 2.3 | MIT | dev server & build |
| vite-plugin-pwa (Workbox) | 2.0 | MIT | offline PWA |
| vitest, fake-indexeddb, typescript | 5.1 / 6.2 / 7.0 | MIT / Apache-2.0 / Apache-2.0 | tests (dev only) |

## 2. Libraries planned or evaluated

| Package | Licence | Use | Decision |
|---|---|---|---|
| abcjs | MIT | notation, sight-singing cursor | adopt (M-T4) |
| VexFlow | MIT | notation + tab | alternative to abcjs/own SVG tab |
| zod | MIT | content-pack validation | adopt (curriculum import) |
| smplr | MIT | sampled instruments | optional |
| Meyda | MIT | chroma, MFCC, spectral flux | optional (or own code) |
| @spotify/basic-pitch | Apache-2.0 | multi-pitch transcription | experimental (Mode C, chords) |
| onnxruntime-web | MIT | run ONNX models in the browser | experimental |
| @tensorflow/tfjs | Apache-2.0 | run TF.js models | experimental (needed by Basic Pitch) |
| Playwright | Apache-2.0 | end-to-end tests with a fake mic | adopt (dev only) |
| Essentia.js | AGPL-3.0 | MIR algorithms | **avoid**: AGPL obligations if distributed |
| SoundTouchJS | LGPL-2.1 | time-stretch of recorded tracks | only if needed |

## 3. Sound assets

| Asset | Source | Licence | Cost | Status |
|---|---|---|---|---|
| Piano reference | synthesised in code | none needed | $0 | **in use** |
| Guitar reference | synthesised (Karplus–Strong) | none needed | $0 | **in use** |
| Voice-like test signal / simulated student | synthesised | none needed | $0 | **in use** (tests only) |
| Metronome clicks | synthesised | none needed | $0 | in use |
| Tanpura / shruti drone | synthesise (planned) | none needed | $0 | planned |
| Sampled grand piano | Salamander Grand Piano | CC-BY 3.0: credit the author in About | $0 | optional upgrade, requires download approval |
| Sampled guitar | **record your own guitar** (phone or USB mic) | yours | $0 (optional mic ~€50–150) | recommended upgrade |
| General MIDI soundfont | FluidR3_GM | MIT | $0 | fallback only |
| Spoken instructions | `speechSynthesis` (on device) | OS voices, local use | $0 | planned |
| Recorded teacher prompts | your voice or a teacher you hire | yours / contract | $0 or session fee | optional |
| Song material (inspirations) | **you supply** lyrics/chords for personal study | rights stay with authors | — | the app bundles no third-party songs or recordings |

## 4. Validation data

| Dataset | Content | Licence (verify on the download page) | Use |
|---|---|---|---|
| **Your recordings** (voice, guitar, both) | the ground truth that matters | yours | all validation gates |
| GuitarSet | acoustic guitar with per-string (hexaphonic) annotations of notes and chords | CC-BY 4.0 | chord & note recognition (§5 of VALIDATION_PLAN) |
| Vocadito | solo singing with f0 and note annotations | CC-BY 4.0 | vocal pitch accuracy |
| MDB-stem-synth | resynthesised stems with exact f0 | CC-BY-NC 4.0 (non-commercial) | pitch tracker benchmark (personal use) |
| MIR-1K | karaoke vocals + accompaniment with pitch labels | research use | Mode B/C mixed-signal tests |

Downloading datasets requires your approval (sizes 1–5 GB). They are used for local benchmarks
only and are never bundled into the app.

## 5. Cost estimate

### Operating (per year)
| Item | Cost |
|---|---|
| Hosting (GitHub Pages / Cloudflare Pages / Netlify free tier), or local only | $0 |
| Backend, analytics, cloud AI, cloud TTS | $0 (none used) |
| Custom domain (optional) | ~$10–20 |
| Apple Developer Program, only if a native iOS app is built | $99 |

### One-off (optional)
| Item | Cost |
|---|---|
| Wired headphones for Mode B (USB-C EarPods or similar) | ~€20–40 |
| Clip-on guitar pickup + 2-channel USB-C audio interface (Mode C hardware path, native only) | ~€60–200 |
| Decent USB-C microphone for recording guitar samples and validation takes | ~€50–150 |
| A voice teacher labelling ~100 attempts for feedback validation (≈ 2–3 h) | ~€100–250 |

### Development effort (interactive-teacher track, focused hours)
See ARCHITECTURE §10 (milestones T0–T6): about **190–290 h** on top of the existing roadmap items.
That is $0 extra in services when built with Claude Code. If commissioned from a freelancer at
€50–100/h it would be about €9.5k–29k.
