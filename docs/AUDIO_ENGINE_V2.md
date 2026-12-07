# Soulwave — Audio Engine v2

Version 1 · 2026-12-06 · supersedes the audio section of ARCHITECTURE v0.2 (§7), which still
describes the shipped v0.1/v0.2 input chain.

Labels used throughout:

* **Shipped**: in the code and covered by tests.
* **Proven**: standard, well-understood technique; build risk only.
* **Needs validation**: works in principle; accuracy must be measured on real recordings before
  learners see scores.
* **Experimental**: research grade; never presented as reliable feedback without passing
  [VALIDATION_PLAN.md](VALIDATION_PLAN.md).

---

## 1. Goals and non-goals

Goals: accurate, explainable measurements for teaching (pitch, timing, notes, chords where
reliable); high-quality reference audio (piano, guitar, drones); low latency; fully on-device; works
in Safari on iPhone and on a MacBook.

Non-goals: inferring emotions, tension, energy or health; cloud processing; live vocal effects.

## 2. Architecture

```
                       ┌──────────────────── Output ─────────────────────┐
 Transport (clock)  ─▶ │ InstrumentEngine  piano · guitar (synth → samples) │
 tempo · loop ·        │ DroneEngine       tanpura · shruti · sine          │──▶ destination
 count-in · metronome  │ Metronome         click / accents                  │      │
                       │ SpeechPrompts     speechSynthesis / recorded       │      │ (leak path when
                       └──────────────────────────────────────────────────┘      │  on speakers)
                                                                                  ▼
 Mic ─▶ getUserMedia(no AEC/NS/AGC) ─▶ HPF ─▶ AudioWorklet frame-tap ─▶ Analysis (main thread → Worker)
                                                   │                       ├ F0: MPM (Pitchy)        [shipped]
                                                   │                       ├ onsets: spectral flux   [planned]
                                                   │                       ├ chroma / CQT            [planned]
                                                   │                       └ ML models (ONNX/TF.js)  [experimental]
                                                   └▶ optional PCM recorder (opt-in, local only)
                       Analysis ─▶ Trackers (pitch, notes, chords) ─▶ Task evaluators ─▶ Feedback rules
                       Gate: capture windows never overlap demos or speech in Mode A
```

Key design decisions
1. **One AudioContext**, resumed inside a user gesture (iOS rule). `audioSession.type =
   'play-and-record'` while the microphone is open (Safari 16.4+). **Shipped.**
2. **Raw microphone**: echo cancellation, noise suppression and AGC disabled, because they distort
   pitch and dynamics. **Shipped.** (Mode B on speakers may opt into AEC; see §6.)
3. **Time-separated capture (Mode A)**: the analyser ignores frames during a demonstration plus a
   250 ms guard. This avoids leakage by design. **Shipped.**
4. **Pure DSP modules** (no browser APIs) so they run in Node tests and can move to a Worker.
   **Shipped** for pitch, tracker, stats, lesson analysis and synths.

## 3. Capability map (the 19 required capabilities)

| # | Capability | Approach | Status |
|---|---|---|---|
| 1 | Virtual piano (notes, scales, intervals, melodies) | Additive piano synth (shipped) → optional sampled piano; keyboard UI (shipped for the comfortable range); sequencer on the Transport | **Shipped** (single notes + keyboard) · sequences planned |
| 2 | Virtual acoustic guitar (notes, chords, strums, arpeggios) | Karplus–Strong strings with fractional-delay tuning (shipped); chords = 6 strings with per-string offsets (strum 10–40 ms spread, down/up); arpeggio patterns on the Transport; upgrade path: your own recorded guitar samples | **Shipped** (single notes) · chords/strums planned (Proven) |
| 3 | Tanpura / configurable drone | Additive drone with slow partial "jawari" brightening per pluck, pattern Pa–Sa–Sa–Sa (or Ma/Ni), tonic + tuning in cents; shruti box = sustained reed-like additive tone | Planned (Proven) |
| 4 | Reference tone & melody playback | InstrumentEngine + Transport | **Shipped** (notes) |
| 5 | Real-time vocal pitch | MPM (Pitchy), 2048/1024 @ 48 kHz, tracker | **Shipped** |
| 6 | Note-by-note melody matching & timing | Note segmentation (pitch-stability + onset), DTW alignment to target notes, per-note cents and onset ms | Planned (Proven; needs validation for timing) |
| 7 | Vocal range & comfortable tessitura | Range = notes **held ≥ 0.25 s** (shipped in Voice); tessitura = time-at-pitch histogram across sessions + comfort self-ratings per region; never a voice-type label | Partly shipped |
| 8 | Automatic transposition | Choose key maximising notes inside the comfortable tessitura; overridable | Planned (Proven) |
| 9 | Guitar single-note recognition | Guitar profile (4096 window, 70–1000 Hz), string suggestion | **Shipped** (Tuner) |
| 10 | Polyphonic chord recognition | Chroma (CQT or STFT-folded) + chord templates + HMM/Viterbi smoothing; alternative: Basic Pitch multi-pitch → chord | **Experimental** |
| 11 | Chord-transition counting | Chroma change detection + chord labels, guitar only (no voice) | **Experimental**; manual tap counter as default |
| 12 | Rhythm / onset / timing | Spectral-flux onsets (guitar strums, claps) + tap input; latency calibration | Planned (Proven for taps; needs validation for audio onsets) |
| 13 | Interactive sheet music & sight-singing | abcjs (MIT) render + cursor; sight-singing = melody matching (6) | Planned (Proven rendering) |
| 14 | Interactive tab & fretboard | SVG fretboard + tab renderer (own code, or VexFlow, MIT) | Planned (Proven) |
| 15 | Ear training with playback | InstrumentEngine + question generator; tap answers | Planned (Proven) |
| 16 | Tempo, looping, count-in | Transport: look-ahead scheduler (shipped for the metronome) extended with loop region and count-in; for recorded audio, playbackRate or a time-stretch (e.g. SoundTouch-based, LGPL) | Planned (Proven) |
| 17 | Audio-guided lessons with spoken instructions | `speechSynthesis` (on-device) or recorded prompts; never overlapping capture windows | Planned (Proven) |
| 18 | Recording & comparison with reference | Opt-in local recording (PCM/MediaRecorder → IndexedDB); compare pitch contours & onsets by DTW; side-by-side playback | Planned (Proven; storage limits on iOS) |
| 19 | Adaptive, error-specific feedback | Task evaluators → feedback rules | **Shipped** for single-note matching |

## 4. Instrument engine

### 4.1 Shipped: synthesised references (`src/audio/instruments/synth.ts`)
* **Piano**: three detuned unison strings (−0.25/0/+0.3¢); stiff-string inharmonicity
  (B ≈ 8×10⁻⁵·(f/110)^0.9) with the fundamental pinned to the target; two-stage decay per partial;
  12 ms hammer noise.
* **Guitar**: Karplus–Strong. The loop is delay N, then a two-point average (½ sample), then a
  first-order Thiran all-pass for the fractional remainder. Loss is compensated for the averaging
  filter's damping and capped below 1 for stability; there is a pick-position comb, a DC blocker and
  two body resonances (110/230 Hz). Range up to A5; higher references fall back to piano.
* Rendered once per note and cached as an `AudioBuffer`.
* **Verified:** every note E3–C6 (piano) and E3–A5 (guitar) is detected within **±3 cents** at
  0.15 s and 0.6 s by the same detector that analyses the voice.

### 4.2 Upgrade path (needs your approval because it downloads assets)
| Option | Licence | Size (approx.) | Notes |
|---|---|---|---|
| Salamander Grand Piano (Yamaha C5) | CC-BY 3.0 (attribution) | full set ~1 GB; a 1-velocity, 16-note subset ~5–10 MB as compressed audio | Common in web pianos; resample to ≤ 48 kHz, Opus/AAC |
| University of Iowa MIS piano | free for any use (per the site's statement) | per-note files | Older recordings; needs trimming |
| **Your own acoustic guitar**, recorded per string/fret | yours | ~6–15 MB for 2 velocities × ~20 notes | Best match to what you will play; no licence questions |
| FluidR3_GM soundfont | MIT | 140 MB full; per-instrument JS ~1–3 MB | Modest quality; quick fallback |
| MusyngKite soundfont | CC-BY-SA 3.0 | per-instrument ~2–5 MB | ShareAlike obligations |

Sampler implementation: the `smplr` library (MIT) or our own 50-line sampler (nearest sample +
`playbackRate` for the semitone in between).

## 5. Analysis pipeline

### 5.1 Pitch (shipped)
`RMS gate (−50 dBFS) → MPM (clarity ≥ 0.9, 65–1100 Hz) → tracker (onset 2 frames, release 3, leap
guard, median 5)`. Frame hop 21 ms; window 43 ms at 48 kHz.

### 5.2 Attempt analysis (shipped, `src/lesson/analysis.ts`)
* Onset = first 3 consecutive voiced frames. The **attack** (first 250 ms) is excluded from the
  sustained pitch.
* Sustained pitch = median cents vs target; steadiness = 1.4826 × MAD.
* Octave check: median within ±60¢ of ±1200¢ → `octave`. Everything else is octave-corrected.
* Scoop = median of the first 120 ms − sustained median (≥ 60¢).
* Drift = late third − early third (≥ 30¢).
* Settle = first 200 ms inside the tolerance band, judged on a ~190 ms moving average so that
  vibrato (4.5–7 Hz) is not mistaken for instability.
* **Verified on synthetic sung notes through the real detector:** ±3¢ with vibrato; ±5¢ with noise at
  about 20 dB SNR and with room reverb; G2–C6.

### 5.3 Onsets and rhythm (planned)
Spectral flux on 1024-point STFT with adaptive threshold (median + k·MAD) and 30 ms refractory time;
strum onsets for guitar; clap/tap detection. Timing compensated by measured round-trip latency (§8).

### 5.4 Chords (experimental)
1. **Chroma**: 4096-sample frames, log-frequency folding 70–2000 Hz, tuning offset estimated from
   the tuner. Templates for maj/min/7/sus; Viterbi smoothing with a chord-change penalty.
   Expected strengths: strummed open chords on a single guitar with no voice. Weaknesses: power
   chords and inversions, muted strings, voice on top, noisy rooms.
2. **Multi-pitch (Basic Pitch, Apache-2.0)**: a lightweight CNN that estimates note activations.
   It runs in TF.js or ONNX Runtime Web; feasible offline, and real time is unproven on iPhone Safari.
   Note set → chord via templates.

Change counting = number of label changes that persist ≥ N frames with confidence ≥ τ. **Shown only
after validation (≥ 90 % count accuracy on your recordings).** A manual tap counter is always
available.

## 6. Mode B — Sing Along with digital accompaniment

| Strategy | How | Expected result | Status |
|---|---|---|---|
| **Wired headphones** | No acoustic path from output to mic | Same accuracy as Mode A | Proven |
| Bluetooth headphones (AirPods) | iOS may switch the mic to the headset's narrowband HFP mic when recording; latency 150–250 ms | Lower mic quality; timing offset | Needs validation |
| Leakage probe | Play a −30 dBFS probe tone for 300 ms at session start; measure mic energy at that frequency | Detects speaker playback reliably | Planned (Proven) |
| Pitch-class masking | Ignore detections whose pitch class matches a currently sounding accompaniment note unless the voice clarity/energy dominates | Removes most false "voice" readings from leaked accompaniment | Needs validation |
| Sparse accompaniment design | Accompaniment that avoids the sung register / doubles it softly; drone below the voice | Reduces confusion | Proven (content choice) |
| Browser AEC (`echoCancellation: true`) | OS echo canceller uses the played signal | Speech-tuned; may attenuate sustained sung tones | Experimental — measure pitch error with and without |
| Own reference cancellation (NLMS adaptive filter in an AudioWorklet, fed with the exact accompaniment signal) | We know the signal exactly | Helps for linear leakage; struggles with room changes and loud levels | Experimental |

Recommendation: **ship B with headphones first**; speakers allowed with the probe and masking, and
labelled "limited feedback".

## 7. Mode C — Sing & Play (voice + acoustic guitar together)

Problem: one microphone hears two overlapping sources whose ranges overlap (guitar E2–B5, a female
voice ~F3–C6). Voice F0 trackers lock onto loud strums; chord recognition hears melody notes.

| Approach | Idea | On iPhone browser | Notes |
|---|---|---|---|
| Polyphonic pitch / multi-pitch estimation | Estimate all F0s, then assign one to "voice" by continuity, vibrato and timbre | Feasible offline; real time uncertain | Assignment is the hard part |
| Chroma chord recognition with voice present | Chords from chroma; melody notes often belong to the chord | Real time feasible | Confusions where melody uses non-chord tones |
| Voice-vs-guitar classification | Per-frame classifier (MFCC/CNN) flags vocal frames | Feasible (small model) | Needs labelled data |
| Source separation (Demucs, Open-Unmix, Spleeter-class) | Separate vocals and accompaniment, then analyse each | Too heavy for real time in Safari; offline on Mac plausible; native iOS with Core ML plausible | Separation artefacts affect pitch |
| Offline analysis | Record the take (locally), analyse afterwards | Feasible | Feedback after the take, not live |
| **Hardware separation** | Clip-on guitar pickup / contact mic + vocal mic into a 2-channel USB-C interface | Safari exposes one input; native iOS can read 2 channels | Most reliable; costs hardware (~€30–150) |
| Native iOS (Swift + AVAudioEngine + Core ML) | Lower latency, multichannel, ANE acceleration | — | Requires Apple Developer Program ($99/yr) for device installs beyond 7-day dev signing |

**Position:** no simultaneous-analysis claims until VALIDATION_PLAN §5 passes on **real mixed
recordings**. Until then Mode C is unscored practice, with optional experimental readouts.

## 8. Latency

| Path | Expected (to be measured) |
|---|---|
| Analysis window + hop (voice) | 43 ms + ≤ 21 ms |
| Tracker onset confirmation | +2 frames (≈ 43 ms) |
| Display | ≤ 16 ms (rAF) |
| Output (`baseLatency` + `outputLatency`) | Mac ~10–30 ms; iPhone ~20–50 ms (speaker), BT 150–250 ms |
| Round trip (out → air → mic → frame) | measured with the loopback probe (VALIDATION_PLAN §4) |

Mode A is insensitive to latency (no synchronisation needed). Modes B/C and rhythm feedback
subtract the measured round-trip latency per device and route.

## 9. Data and privacy
* Measurements only by default (`attempts`, `sessions`); no audio is stored.
* Recording (capability 18) is opt-in, local, deletable, and (optionally) encrypted with a passphrase.
* No network calls for analysis; ML models are bundled assets.

## 10. Libraries

| Library | Use | Licence | Status |
|---|---|---|---|
| Pitchy | MPM pitch detection | MIT | in use |
| Dexie | IndexedDB | Apache-2.0 | in use |
| React, Vite, vite-plugin-pwa / Workbox | UI, build, offline | MIT | in use |
| Vitest, fake-indexeddb, TypeScript | tests, types | MIT / Apache-2.0 | in use (dev) |
| abcjs | notation rendering + playback cursor | MIT | planned |
| VexFlow | notation + tablature | MIT | optional alternative |
| smplr | sampled instruments | MIT | optional (sample upgrade) |
| Meyda | audio features (chroma, MFCC, flux) | MIT | optional (or own code) |
| Basic Pitch (TS) | multi-pitch / note transcription | Apache-2.0 | experimental |
| ONNX Runtime Web / TensorFlow.js | run small models on device | MIT / Apache-2.0 | experimental |
| Essentia.js | MIR algorithms (chords, melody) | **AGPL-3.0** | avoid unless licence is acceptable |
| SoundTouchJS | time-stretch for recorded audio | LGPL-2.1 | only if recorded backing tracks need slowing |

Full asset, licence and cost list: [LIBRARIES_ASSETS_COSTS.md](LIBRARIES_ASSETS_COSTS.md).
