# Soulwave — Audio Accuracy & Latency Validation Plan

Version 1 · 2026-12-06.

Principle: **a measurement is shown to the learner as feedback only after it has passed its gate
on real recordings made with the devices you will use** (MacBook, iPhone). Synthetic
tests prove the code is correct; only real recordings prove the teacher is right.

---

## 1. Levels of evidence

| Level | What | Status |
|---|---|---|
| L0 Unit (synthetic) | Synthetic voices/strings through the real detector; deterministic | **109 tests passing** |
| L1 Pipeline in browser | Test input / simulated student through AudioWorklet, tracker, lesson, DB | **Done on macOS** (§7) |
| L2 Public datasets | GuitarSet, Vocadito etc. with annotated ground truth | planned |
| L3 Your recordings | Labelled takes on MacBook + iPhone in your practice room | planned (needs you) |
| L4 Teacher agreement | A voice teacher labels attempts; compare with the app's feedback | optional |

## 2. Pitch accuracy (voice and single guitar notes)

**Ground truth.** For your recordings, an offline reference tracker (pYIN in librosa, or CREPE
"full"), checked by ear on disagreements. For datasets, the provided f0 annotations.

**Metrics (voiced frames only)**
* Raw pitch accuracy at ±50¢ (MIREX RPA); **fine accuracy** at ±20¢ and ±10¢.
* Median absolute error (cents); 95th-percentile error.
* Gross error rate: > 100¢, and octave errors separately.
* Voicing recall and false-alarm rate (silence or breath reported as a note).

**Gates to show scores**
| Metric | Gate |
|---|---|
| Frames within ±20¢ of reference | ≥ 95 % |
| Median absolute error | ≤ 8¢ |
| Octave errors | ≤ 1 % of voiced frames |
| Attempt-level median error vs reference median | ≤ 5¢ for 95 % of attempts |
| Voicing false alarms in silence/room noise | ≤ 2 % |

**Recording set (L3, ~45 min total).** On each device:
* 40 Listen & Repeat attempts across your comfortable range (sung naturally, some deliberately
  flat/sharp/scooped/octave);
* 3 sustained vowels per register (low/middle/high), 5 s each, soft and medium loudness;
* 10 guitar single notes per string (open and 5th/7th fret), picked and plucked;
* 30 s of room silence, 30 s of speaking (to check false alarms).

Recording tool: a planned hidden "lab" page records PCM plus the app's live frame results side by
side (local files only). Until then: Voice Memos (lossless setting) plus analysis by a local script.

## 3. Melody and timing

* Onset F-measure (mir_eval, ±50 ms tolerance); median onset error (ms).
* Note-level accuracy: correct pitch (±50¢) and onset within ±100 ms.
* DTW alignment cost vs the reference melody.
* **Gates:** onset F1 ≥ 0.9; median onset error ≤ 30 ms after latency compensation.

## 4. Latency

| Measurement | Method | Target |
|---|---|---|
| Round trip (out → mic) | **Loopback probe:** play a 5 ms click through the speaker or a cable, capture it, cross-correlate with the sent signal; 20 repetitions | measured per device/route; jitter ≤ 5 ms |
| Reported vs real | compare with `ctx.baseLatency + ctx.outputLatency` | difference documented |
| Pitch display latency | step-change test signal (A3 → C4) → frame where the display changes | ≤ 120 ms |
| Tap latency | tap along to clicks for 30 s; mean offset = touch + display latency | calibrated offset stored per device |
| Feedback after a Mode A attempt | end of singing → feedback visible | ≤ 700 ms (current rule: 0.6 s silence) |

Routes to test: built-in speaker + built-in mic; wired headphones; AirPods (expect HFP mic switch and
150–250 ms output latency); Mac built-in.

## 5. Polyphony, Mode B leakage and Mode C

### 5.1 Chord recognition (guitar only)
* Data: GuitarSet (comp recordings) + 10 minutes of your own strumming (open chords used in the
  curriculum), annotated with chord and change times.
* Metrics: weighted chord symbol recall (WCSR, majmin vocabulary); segmentation quality; change-count
  error per minute.
* **Gates:** WCSR ≥ 85 % on your guitar recorded with the iPhone; change-count error ≤ 10 %.
  Below the gate the feature stays manual (tap counting).

### 5.2 Chord-transition counting
* 20 one-minute takes of two-chord changes at different speeds; ground truth = tap annotation.
* Gate: |auto − true| ≤ 10 % in ≥ 90 % of takes, and never overcounting by > 3.

### 5.3 Mode B leakage
* Play the accompaniment through the speaker at three volumes; sing a known melody; repeat with
  wired headphones.
* Measure: pitch error and false voice detections with **(a)** no mitigation, **(b)** pitch-class
  masking, **(c)** browser AEC on, **(d)** NLMS reference cancellation.
* Gate: speaker mode may show pitch feedback only if error metrics stay within 1.5× the headphone
  baseline. Otherwise speaker mode is limited to timing feedback.

### 5.4 Mode C (simultaneous voice + guitar) — real mixed recordings required
* Data: 30 takes of you singing and strumming simple songs, each recorded with
  **(1)** the iPhone mic (the mix) and simultaneously **(2)** a close vocal mic and/or a guitar
  pickup to create ground-truth stems. Also 10 semi-synthetic mixes (separately recorded voice and
  guitar, summed) for comparison only, **never** as proof.
* Metrics: vocal pitch RPA/fine accuracy on the mix vs the close-mic stem; chord WCSR on the mix;
  voice/guitar frame classification accuracy.
* Candidates: chroma + masking; Basic Pitch + voice assignment; offline separation (Demucs-class on
  Mac); two-input hardware path (native).
* **Gate for any real-time Mode C claim:** vocal fine accuracy (±20¢) ≥ 90 % and chord WCSR ≥ 80 %
  on the real mixed takes, on the iPhone. Until met, Mode C is unscored.

## 6. Feedback validity
* 100 Listen & Repeat attempts (yours), labelled by a voice teacher (or by you, blind, from the
  recordings) as: on target / flat / sharp / wrong note / octave / scoop / unsteady.
* Compare with the app's primary feedback code: Cohen's κ ≥ 0.6, and no "on target" message when the
  label is wrong-note or octave.
* Use disagreements to tune thresholds (tolerances, scoop 60¢, drift 30¢, unsteady 35¢, settle
  0.6 s) and record each change in the changelog.

## 7. Results so far

### 7.1 Automated (L0), `npm test` → 158/158 (v0.3.0; 109 before stabilization)
| Check | Result |
|---|---|
| Piano reference E3–C6, guitar E3–A5, detected at 0.15 s and 0.6 s | all within ±3¢ |
| Sung note with ±15–20¢ vibrato, offsets −40…+25¢ | measured within ±3¢ |
| With noise (~20 dB SNR) | within ±5¢ |
| With room reverb (3-comb, ~0.4 s) | within ±5¢ |
| G2–C6 range | within ±4¢ |
| Octave, wrong-note, scoop, drift, unsteady, no-voice, too-short | classified correctly |
| Feedback text never mentions humming, tension, emotion, health ("human" no longer a false hit) | asserted |
| Guitar E2, A2, D3 references | within ±3¢ |
| Listen timing, iOS audio session states, note cache (fakes, not devices) | asserted |
| Adaptive rules (level up/down, closer note, unscored silence, stays in range) | asserted |

### 7.2 macOS browser run (L1), 2026-12-06, simulated student via the real AudioWorklet
| Scripted response | Measured | Feedback | Decision |
|---|---|---|---|
| −28¢ | −28.2¢ | On the note (L1 ±30¢), later "a little flat" wording | new note |
| +4¢ | +5.1¢ | On the note | new note |
| +3¢ with −160¢ scoop | +3.8¢, scoop tip | On the note + start-on-the-note tip | level up (3 in a row) |
| one octave up | octave +1, +1.1¢ | Right note, one octave higher | repeat |
| −2 semitones +10¢ | −190.8¢ | About 2 semitones below | closer note |
| +38¢ at L3 ±20¢ | +37.4¢ | Noticeably sharp | repeat |
| 0.3 s note | too short | not scored | try again |
| −28¢ on guitar reference, L3 | −29¢ | Slightly flat, aim a little higher | repeat |

Also checked: the lesson saved to the Log ("7 of 11 matched · level 3 · ±20¢"); level and range
persisted; a "Painful" check-in during the lesson stopped and saved it and blocked restarting; no
console errors; no horizontal overflow at 430 px.

### 7.3 Not yet validated
Real voice and real guitar on the MacBook and iPhone (L3), latency (§4), any polyphonic, Mode B
speaker or Mode C claim. The browser pane used for testing has no microphone permission, so the
real-mic path still has to be tested on real devices.
v0.3 browser re-run and the full status: AUDIO_VALIDATION_REPORT.md.
