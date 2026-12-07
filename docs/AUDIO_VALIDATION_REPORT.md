# Soulwave v0.3.0 — Audio validation report

Date: 2026-12-07. Levels as in `VALIDATION_PLAN.md` §1: **L0** synthetic signals in automated
tests, **L1** the app in a browser with the built-in simulated student, **L2** public datasets,
**L3** your own recordings on your MacBook and iPhone, **L4** a teacher's labels.

> **Status: L0 + L1 only. Nothing here has been validated with a real voice, a real guitar, a real
> microphone or an iPhone.** Synthetic results show that the code does what it was designed to do.
> They are not real-world accuracy. Every pitch feature is therefore labelled
> *"not yet validated on real recordings"* until the L3 gates in `VALIDATION_PLAN.md` §2 pass.

## 1. What each capability may show today

| Capability | Matrix status | Evidence | Shown to the learner |
|---|---|---|---|
| Real-time vocal pitch (Voice screen) | Shipped | L0 + L1 | measured note and cents; not validated on real recordings |
| Listen & Repeat feedback (single note) | Shipped | L0 + L1 | one correction plus the measurements; not validated on real recordings |
| Guitar single-note tuner | Shipped | L0 + L1 | cents per string; not validated on real recordings |
| Piano / guitar reference notes | Shipped | L0 (pitch exact) | sound only. Whether it sounds good is a listening check on the iPhone speaker (not done) |
| Melody and timing | Validate | — | not built |
| Audio onsets / strum timing | Validate | — | not built |
| Tap timing | Proven | — | not built; needs latency calibration (§4) first |
| Chords, chord changes | Experimental | — | not built; never a grade |
| Sing & Play (voice + guitar together, Mode C) | Experimental | — | not built; never scored |

## 2. L0 — automated, `npm test` → 158/158 (before v0.3 stabilization: 109)

| Check | Result |
|---|---|
| Piano reference E3–C6, guitar E3–A5, detected at 0.15 s and 0.6 s | all within ±3¢ |
| **New:** guitar E2, A2, D3 (the Tuner's references) at 0.15 s and 0.8 s | within ±3¢ |
| Sung note, ±15–20¢ vibrato, offsets −40…+25¢ | within ±3¢ |
| With noise (~20 dB SNR) / room reverb (~0.4 s) | within ±5¢ |
| G2–C6 range | within ±4¢ |
| Octave, wrong note, scoop, drift, unsteady, no voice, too short | classified correctly |
| **New:** when listening ends (2.2 s of voice / 0.6 s of silence / 6 s limit) | asserted (`listen.test.ts`) |
| **New:** pause before listening = note end + 0.25 s + output latency (max 0.2 s) | asserted |
| **New:** iOS audio session: `play-and-record` with any mic open, `playback` otherwise | asserted with a fake `navigator.audioSession`; **real iOS behaviour unknown** |
| **New:** note cache (LRU 24) and silent prefetch | asserted with a fake AudioContext |

## 3. L1 — browser run, 2026-12-07 (Chromium on macOS, simulated student, real AudioWorklet)

| Scripted response | Measured | Feedback shown |
|---|---|---|
| −28¢ | −27¢ | "On the note, a little flat (−27¢)", level 1 ±30¢ |
| +4¢ | +4¢ | "On the note (+4¢)" |

After the review fixes the run was repeated in close-mic mode (−28¢ → −28¢, +4¢ → +4¢, Stop returns to
setup). The paused Voice screen shows no vocal exercise.

The test voice is now one shared source (`buzzSource`), and its readings match v0.2 (−28.2¢ then,
−27¢ now; same script). After the page was reloaded mid-lesson, the Log kept the lesson
("2 of 2 matched · average error 16¢"). No console errors.

The full v0.2 L1 run (octave, wrong note, scoop, too short, guitar reference, safety stop) is in
`VALIDATION_PLAN.md` §7.2. The analysis code it exercised has not changed in v0.3.

## 4. Not validated: needs real-device tests

- Pitch accuracy on your voice and guitar (VALIDATION §2: ≥ 95 % of frames within ±20¢ of a reference f0).
- Whether the iOS silent switch still mutes reference notes, the tuner or the metronome after the v0.3 audio-session change.
- Real output latency on the iPhone speaker, wired headphones and Bluetooth (VALIDATION §4).
- Reference-note leakage into the microphone in your room, with and without "close the microphone".
- How the piano and guitar synths sound on the iPhone speaker.
- Any timing, chord, Mode B speaker or Mode C claim.

The browser pane used for testing has no microphone access, so no real-microphone path ran in this release.
