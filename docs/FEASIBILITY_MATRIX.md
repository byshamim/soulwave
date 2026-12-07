# Soulwave — Feasibility Matrix

Version 1 · 2026-12-06. Ratings describe **Soulwave's ability to give trustworthy teaching
feedback**, not whether a demo can be built.

Status

* **Shipped**: implemented, unit-tested, checked in the browser with the test input.
* **Proven**: standard technique, low technical risk; build effort only.
* **Validate**: likely to work; accuracy must be measured on real recordings before showing scores.
* **Experimental**: research grade. It may be shown as an *experimental readout*, never as a grade.
* **Not reliable**: do not build as feedback in the PWA.

Platforms: **Web** = Safari on iPhone / macOS (PWA). **Native** = Swift/AVAudioEngine
(would need the Apple Developer Program, $99/yr, for normal device installs).

| # | Capability | Status | Web | Native | Expected accuracy / limits | Validation gate | Milestone |
|---|---|---|---|---|---|---|---|
| 1 | Virtual piano | **Shipped** (notes + keyboard) | ✓ | ✓ | Pitch exact (±3¢ verified); timbre "good teaching piano", not concert | Listening check on iPhone speaker | T1 (sequences) |
| 2 | Virtual acoustic guitar | **Shipped** (notes); chords/strums Proven | ✓ | ✓ | Pitch exact; realism improves with your recorded samples | Listening check | T2 |
| 3 | Tanpura / drone | Proven | ✓ | ✓ | Synthesised; not a sampled tanpura | Listening check | T2 |
| 4 | Reference tone & melody playback | **Shipped** (notes) | ✓ | ✓ | Sample-accurate scheduling | — | T1 |
| 5 | Real-time vocal pitch | **Shipped** | ✓ | ✓ | ±3¢ synthetic, ±5¢ with noise/reverb; octave errors possible with breathy/fry voice | VALIDATION §2: ≥ 95 % frames within ±20¢ vs reference f0 on your voice | T0 (now) |
| 6 | Melody matching & timing | Validate | ✓ | ✓ | Pitch per note ±10¢; onset ±30–50 ms after latency calibration | VALIDATION §3: onset F1 ≥ 0.9 at ±50 ms | T3 |
| 7 | Range & tessitura | Partly shipped | ✓ | ✓ | Range from held notes is robust; "comfortable" needs self-report | Compare with your own judgement over 2 weeks | T1 |
| 8 | Automatic transposition | Proven | ✓ | ✓ | Deterministic | Unit tests | T3 |
| 9 | Guitar single-note recognition | **Shipped** (tuner) | ✓ | ✓ | ±1–2¢ sustained; first 100 ms unstable (attack) | VALIDATION §2 on your guitar | T0 |
| 10 | Polyphonic chord recognition | **Experimental** | ◐ real time (chroma), ✓ offline | ✓ (Core ML) | Literature on clean guitar: high majmin recall; real rooms and phone mics unknown | VALIDATION §5: WCSR ≥ 85 % on your guitar alone | T5 |
| 11 | Chord-transition counting | **Experimental** | ◐ | ✓ | Competitor users report miscounts; risk of overcounting | ≥ 90 % count accuracy per minute on your recordings; else manual tap only | T5 |
| 12 | Rhythm / onset / timing | Proven (taps) · Validate (audio onsets) | ✓ | ✓ | Taps ±10–20 ms after calibration; strum onsets ±20–40 ms | VALIDATION §4 | T3 |
| 13 | Sheet music & sight-singing | Proven (render) · Validate (scoring = #6) | ✓ | ✓ | As #6 | as #6 | T4 |
| 14 | Tab & fretboard | Proven | ✓ | ✓ | Display only | — | T4 |
| 15 | Ear training | Proven | ✓ | ✓ | Answers by tap: exact | — | T2 |
| 16 | Tempo, loop, count-in | Proven | ✓ | ✓ | Synth/MIDI: exact; recorded audio needs time-stretch (artefacts below ~70 %) | — | T2 |
| 17 | Spoken instructions | Proven | ✓ (speechSynthesis) | ✓ | Voice quality varies by device | Listening check | T2 |
| 18 | Recording & comparison | Proven | ✓ (storage quota) | ✓ | DTW comparison robust for pitch contour | Unit tests + manual | T4 |
| 19 | Adaptive error-specific feedback | **Shipped** (single note) | ✓ | ✓ | Only as good as #5/#6 measurements | VALIDATION §6: agreement with a teacher's labels (κ ≥ 0.6) | T0–T3 |

## Voice + guitar integration

| Mode | Status | Web | Native | Feedback allowed | Gate |
|---|---|---|---|---|---|
| **A. Listen & Repeat** | **Shipped** (single note) | ✓ | ✓ | Full pitch feedback | §2 on your voice (Mac + iPhone) |
| **B. Sing Along — wired headphones** | Proven | ✓ | ✓ | Full pitch + timing | Leakage probe confirms < −50 dB |
| B. Sing Along — speakers | Experimental | ◐ | ◐ (better AEC control) | Timing; pitch only on unmasked notes | VALIDATION §5.3 leakage tests |
| B. Sing Along — Bluetooth | Validate | ◐ | ◐ | Possibly reduced (HFP mic) + latency offset | Device test |
| **C. Sing & Play — live, one mic** | Experimental | ✗ real time | ◐ | None as a grade; optional experimental readouts | VALIDATION §5 on real mixed recordings |
| C. Sing & Play — offline after the take | Experimental | ◐ | ✓ | After-take hints, labelled experimental | as above |
| C. Sing & Play — two inputs (pickup + vocal mic) | Validate | ✗ (one input in Safari) | ✓ | Pitch + chords, near Mode A/B quality | 2-channel interface test |

## Mode C research items

| Technique | Maturity | Cost to try | Main risk |
|---|---|---|---|
| Multi-pitch estimation (Basic Pitch) | open model, offline-ready | low (Apache-2.0) | assigning the voice line; speed on iPhone Safari |
| Chroma chord recognition | mature | low | melody notes bias chroma |
| Source separation (Demucs-class) | mature offline on desktop | medium (model size 80–300 MB) | real time infeasible in browser; artefacts |
| Voice/guitar frame classifier | straightforward | medium (needs labelled frames) | your recordings are the training data |
| On-device ML (ONNX/TF.js, Core ML natively) | mature runtimes | low–medium | memory/thermal limits on phone |
| Offline fallback | simple | low | feedback is not live |
| Browser vs native | — | native: $99/yr + Swift work | PWA cannot read 2 input channels or control routing finely |

## Explicitly out of scope
Trauma, emotional "blockage", chakra or energy detection; vocal health assessment or diagnosis;
inference of tension or breath-support quality from audio.
