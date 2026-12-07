# SOULWAVE — Technical Architecture & Plan

*Discover. Liberate. Express.*

Version: architecture v0.3 · prototype v0.3.0 · 2026-12-07
(Project renamed from *Inner Voice* to **Soulwave**. Existing local data is migrated automatically.)

This document defines **structure, not curriculum.** The educational content (research reports
and the structured exercise database prepared in NotebookLM) is being finalised separately and
will be imported through the pipeline in §5. Nothing here specifies which exercises to do, in
what order, or for how long beyond the fixed time frame you set (15 + 60 minutes, six days a week,
26 weeks).

Contents

1. Product frame — journey, daily rhythm, modules
2. Technical architecture
3. Module architecture (the eight modules)
4. Technology selection
5. Content integration (NotebookLM → Soulwave)
6. Database schema
7. Audio processing pipeline
8. Adaptive practice engine
9. Vocal safety policy
10. Development roadmap
11. Testing strategy
12. Known technical limitations
13. Estimated development & operating costs
14. Prototype status & test reports

---

## 1. Product frame

### 1.1 The 26-week journey

| Parameter | Value | Source |
|---|---|---|
| Duration | 26 weeks | your requirement |
| Practice days | 6 per week + 1 rest day (weekday configurable) | your requirement |
| Morning Voice Ritual | 15 minutes, every practice day | your requirement |
| Main daily practice | 60 minutes, every practice day | your requirement |
| Total planned practice | 156 days · 39 h ritual + 156 h main ≈ **195 hours** | derived |
| Week content, phases, goals, exercise order | **from the curriculum data** | NotebookLM (pending) |

Journey position is tracked as **practice-day index (1–156)**, not only by calendar date. A missed
day does not skip content and is never "made up" by doubling the next session (see §8). The
calendar week is still shown ("Week 7 of 26") so the journey stays anchored in time. The curriculum
may override this with its own pacing rules once supplied.

### 1.2 Daily rhythm

```
Practice day                                              Rest day
┌─────────────────────────────┐   ┌─────────────────────────────────────┐   ┌──────────────┐
│ Morning (15 min)            │   │ Main practice (60 min)              │   │ No plan.     │
│ 1. Voice check-in (≈20 s)   │   │ 1. Check-in refresh (comfort,energy)│   │ Tools remain │
│ 2. Safety gate              │   │ 2. Safety gate                      │   │ available.   │
│ 3. Morning Voice Ritual     │   │ 3. Blocks from the week template    │   └──────────────┘
│    (content-defined steps)  │   │    (modules × minutes, content)     │
│ 4. Optional one-line note   │   │ 4. Short reflection / journal       │
└─────────────────────────────┘   └─────────────────────────────────────┘
```

The 60-minute main practice is **not** 60 minutes of singing. It combines vocal and non-vocal
modules according to the week template, and the engine enforces a vocal-load budget whose limits
come from the research content (§8).

### 1.3 The eight modules and the three intentions

The original LEARN / LIBERATE / CREATE modes become *intentions* that group the modules:

| # | Module | Intention | Voice use | Feedback style |
|---|---|---|---|---|
| 1 | Morning Voice Ritual | Liberate | per step (content-defined) | unscored |
| 2 | Voice Liberation | Liberate | vocal (+ non-vocal somatic steps) | **never scored** |
| 3 | Vocal Academy | Learn | vocal | objective measurement |
| 4 | Music Theory and Sight Reading | Learn | reading: none · sight-singing: vocal | objective (answers, pitch) |
| 5 | Ear Training and Rhythm | Learn | listening/tapping: none · call-and-response: vocal | objective (answers, timing) |
| 6 | Acoustic Guitar | Learn | none | objective where reliable (tuning, timing) |
| 7 | Mantra Singing and Nada Yoga | Liberate | chanting: vocal · listening: none | unscored |
| 8 | Creative Studio and Song Practice | Create | mixed | unscored |

### 1.4 Musical inspirations

Ajeet, Nessi Gomes, Peia and Ayla Schafer are **stylistic references**. In the architecture they
appear as `inspirations` tags on content items and songs (e.g. to filter repertoire or drone
settings). Soulwave ships **no** recordings, lyrics or chord sheets of their works. Songs you
choose to learn are entered or imported by you for personal practice (§3, module 8); links to
official artist pages or streaming services may be stored as plain URLs. No affiliation or
endorsement is implied anywhere in the app.

---

## 2. Technical architecture

A **local-first, client-only Progressive Web App**: no backend, no accounts, no analytics, no
cloud audio processing. Everything — analysis, data, recordings — stays on the device.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ UI (React)                                                                   │
│  Today (ritual + main plan) · 8 module hubs · Tools · Progress · Journal     │
├──────────────────────────────────────────────────────────────────────────────┤
│ Session runner — plays a PlanItem with the right "player" (§3.2)             │
├──────────────────────────────┬───────────────────────────────────────────────┤
│ Domain core (pure TS)        │ Players / tools                               │
│  Vocal safety gate  ◄────────┼─ every vocal player asks the gate first       │
│  Practice engine (§8)        │  guided-steps · pitch-feedback · drone        │
│  Journey & calendar          │  notation+quiz · ear-trainer · rhythm-tapper  │
│  Content repository          │  guitar (tuner, chord diagram, change drill)  │
│  Content importer+validator  │  counter/breath pacer · recorder · song sheet │
│  Metrics & progress          │                                               │
├──────────────────────────────┴───────────────────────────────────────────────┤
│ Audio engine (singleton): AudioContext lifecycle + iOS session, mic graph,   │
│ FrameTap worklet, MPM analysis, output voices (tones, drones, metronome),    │
│ MediaRecorder (opt-in)                                                       │
├──────────────────────────────────────────────────────────────────────────────┤
│ Storage: IndexedDB via Dexie (data, content packs, recording blobs)          │
├──────────────────────────────────────────────────────────────────────────────┤
│ Service worker (Workbox): precache app shell, worklets, content packs        │
└──────────────────────────────────────────────────────────────────────────────┘
```

Principles

1. **Local-first & private by default.** No network requests after install. Raw audio is never
   persisted unless you press *Record*; otherwise only summary numbers are stored.
2. **Content is data, not code.** Exercises, weeks, rituals, mantra texts and session templates are
   imported JSON. Code ships the players, the engine and the rules. The app never generates
   exercise content.
3. **Safety above adaptation.** The vocal safety gate (§9) is a hard rule evaluated before the
   engine scores anything, and again inside every vocal player.
4. **Pure, tested core.** Music math, detection post-processing, metrics, scheduling, safety rules
   and the engine are pure TypeScript, tested in Node.
5. **One audio engine.** A single shared `AudioContext` and microphone stream (iOS reliability).
6. **Honest feedback.** Measured modules show objective numbers. Liberation, ritual, mantra and
   creative work are never scored. Nothing claims to infer emotions, trauma, energy centres or health.

---

## 3. Module architecture

### 3.1 What each module needs (capabilities only; content comes from the curriculum)

| Module | Players / tools it uses | New capabilities required | Records |
|---|---|---|---|
| **1 Morning Voice Ritual** | guided-steps, drone (optional), breath pacer | fixed 15-min time-box; step-level `requiresVoice` so the ritual degrades safely when voice is paused | completion, minutes, optional note |
| **2 Voice Liberation** | guided-steps, free exploration view (pitch trace with **no** numbers), recorder, journal | "unscored" display mode of the pitch view; private recording with one-tap delete | completion, journal text, optional recordings |
| **3 Vocal Academy** | pitch-feedback ✅, reference tones ✅, range assessment, pitch matching | target sequences from content; range assessment protocol from content | accuracy, steadiness, range (✅ prototype) |
| **4 Music Theory & Sight Reading** | notation renderer, quiz engine, pitch-feedback for sight-singing | ABC notation rendering (abcjs), question types from content (identify, read, sing) | answer accuracy, response time, sight-singing pitch accuracy |
| **5 Ear Training & Rhythm** | ear-trainer (synth playback, tap answers), rhythm-tapper, metronome ✅ | interval / scale-degree / chord-quality generators; tap capture with latency calibration | answer accuracy, tap timing error (ms) |
| **6 Acoustic Guitar** | tuner ✅, metronome ✅, chord diagram, chord-change drill, strumming patterns | SVG chord diagrams; drill timer driven by metronome; self-reported clean changes | tuning, BPM reached, changes per minute (self-report/tap) |
| **7 Mantra Singing & Nada Yoga** | drone (tonic + fifth, shruti-like), guided-steps, repetition counter (e.g. mala), breath pacer, listening sessions | sustained drone with selectable tonic & A4; repetition counter; mantra text with transliteration & translation fields from content | completion, repetitions, minutes |
| **8 Creative Studio & Song Practice** | song sheet player, drone, metronome ✅, recorder, journal | ChordPro song format (user-provided), transpose/capo, section looping, tempo; improvisation over drone | minutes, songs practised, optional recordings |

✅ = exists in the prototype.

### 3.2 Shared players (built once, reused across modules)

| Player | Used by | Notes |
|---|---|---|
| `guided-steps` | 1, 2, 7 | Timed steps with text, optional audio cue (bell), pause/resume; skips `requiresVoice` steps when the gate is closed |
| `pitch-feedback` | 3, 4, 5, 2 (unscored mode) | The prototype Voice screen, parameterised by targets and display mode |
| `drone` | 1, 7, 8, 3 | Synthesised tonic/fifth pad; Web Audio or Tone.js; tuned to A4 setting |
| `notation-quiz` | 4 | abcjs rendering + answer checking |
| `ear-trainer` | 5 | Plays generated items, collects tap/click answers (no singing needed) |
| `rhythm-tapper` | 5, 6 | Metronome + tap timing with per-device latency calibration |
| `guitar-drill` | 6 | Chord diagrams, change timer, strumming pattern display |
| `counter` / `breath-pacer` | 1, 7 | Repetition count, inhale/exhale pacing |
| `recorder` + `journal` | 2, 8 | Opt-in, local only, deletable |
| `song-sheet` | 8 | ChordPro rendering, transpose, loop sections |

---

## 4. Technology selection

| Technology | Verdict | Reasoning |
|---|---|---|
| **React 19 + TypeScript (strict)** | ✅ In use | Mature ecosystem; audio stays outside React (engine, refs, canvas). |
| **Vite + vite-plugin-pwa** | ✅ In use | Fast builds, HTTPS dev for iPhone, Workbox service worker. Update mode: *prompt* (never reloads mid-practice). |
| **Web Audio API** | ✅ Core | Synthesis, scheduling, mic analysis; supported in iOS Safari. |
| **AudioWorklet** | ✅ In use | Frame capture on the audio thread (2048/4096-sample windows, hop 1024). |
| **Pitchy (MPM)** | ✅ In use | Small, MIT, returns clarity; strong for voice; validated in tests. |
| **YIN** | ⏸ Benchmark only | Implement only to compare against MPM on your real recordings. |
| **Tone.js** | ⏸ Modules 7 & 8 | Drones, pads, Transport-synced loops; lazy-loaded. Plain Web Audio may suffice for the drone. |
| **Essentia.js** | ⚠️ Offline only, optional | AGPL-3.0, multi-MB WASM; only for analysing a saved recording, never real-time. |
| **IndexedDB via Dexie 4** | ✅ In use | Versioned schema (now v2), migrations, bulk import, blobs. |
| **abcjs** (MIT) | ✅ Planned, module 4 | Renders standard notation from ABC text — easy for content authors and NotebookLM exports; can also play notation back. (VexFlow is lower-level; not needed.) |
| **zod** | ✅ Planned, §5 | Runtime validation of imported content with readable errors. |
| **ChordPro** text format | ✅ Planned, module 8 | Open, plain-text lyrics+chords format; easy to type or paste; supports transpose. |
| SVG chord diagrams | ✅ Planned, module 6 | Small in-house component (or MIT `svguitar`), no heavy dependency. |
| MediaRecorder | ✅ Planned, modules 2 & 8 | Safari → `audio/mp4`, Chrome → `audio/webm;codecs=opus`. |
| Vitest + fake-indexeddb | ✅ In use | 83 unit tests. |
| Playwright | ✅ Planned | Fake-microphone WAV fixtures for deterministic E2E pitch tests. |

---

## 5. Content integration (NotebookLM → Soulwave)

The research reports and the structured exercise database will be integrated later through a
**reviewed, validated import** — never by generating content inside the app.

```
NotebookLM export            Adapter                Validation              Review              Install
(table → CSV / JSON /  ──►   scripts/import-    ──►  zod schema       ──►   human-readable ──►  content pack
 Markdown; reports as          notebooklm.ts          soulwave/content@1     report: counts,       (versioned JSON,
 reference PDFs)               maps columns to        + cross-references     warnings, missing     precached offline)
                               canonical fields       + safety rules         safety fields         → IndexedDB
```

Rules

1. **Mandatory safety fields.** Every item must declare `requiresVoice` and, if vocal,
   `vocalLoad`. Items missing them are rejected, not guessed.
2. **Provenance.** Each item keeps `source` (report / section) and `reviewed` (by, date).
3. **Stable ids.** Progress is keyed by item id, so content can be revised without losing history.
4. **Preview before commit.** Import shows adds / updates / removals; nothing changes until confirmed.
5. **Versioned packs.** `contentPacks` records version, date and checksum; rollback is possible.

Canonical item shape (fields only — no content):

```ts
ContentItem {
  id: string; version: number;
  module: ModuleId;                        // one of the eight
  kind: 'exercise' | 'ritual' | 'mantra' | 'lesson' | 'quiz' | 'drill' | 'song-template';
  title: string; summary?: string;
  steps?: { text: string; durationSec?: number; requiresVoice: boolean; cue?: string }[];
  durationMin?: number;
  weekRange?: [number, number]; phase?: string; level?: number;
  skills: string[]; prerequisites?: string[];
  requiresVoice: boolean; vocalLoad?: 0 | 1 | 2 | 3; requiresGuitar?: boolean;
  energyFit?: ('low' | 'medium' | 'high')[];
  player: PlayerId; params?: Record<string, unknown>;   // targets, BPM, tonic, ABC text…
  measured: boolean;                                     // false for liberation/ritual/mantra/creative
  safetyNotes?: string; stopIf?: string[];
  inspirations?: string[]; tags?: string[];
  text?: { original?: string; transliteration?: string; translation?: string };  // e.g. mantras
  source: { report: string; section?: string }; reviewed?: { by: string; at: string };
}

CurriculumWeek {
  week: 1..26; phase?: string; goals: string[];
  ritual: { pool: string[] };                                  // item ids for the 15-min ritual
  main: { module: ModuleId; minutes: number; pool: string[] }[];// blocks summing to 60
  vocalBudget?: { maxVocalMinutes: number; maxContinuousMinutes?: number };
  checkpoints?: { day: number; itemId: string }[];             // e.g. range re-assessment
  progression?: { skill: string; advanceWhen: string }[];      // criteria from the research
}
```

---

## 6. Database schema (IndexedDB / Dexie)

| Version | Status | Tables |
|---|---|---|
| v1 | shipped (v0.1) | `sessions 'id, startedAt, activity, mode'`, `settings 'key'` |
| v2 | shipped (v0.2) | + `checkIns 'id, at'`; `sessions` gains `module` index |
| **v3** | **shipped (v0.3)** | + `attempts 'id, at, lessonId, sessionKey, targetMidi'` (one row per Listen & Repeat attempt) |
| v4 | planned | `journey`, `contentPacks`, `contentItems`, `curriculumWeeks`, `dailyPlans`, `planItems`, `skillStates`, `moduleProgress` |
| v5 | planned | `journal`, `recordings`, `recordingBlobs`, `songs`, `imports` |

The database was renamed `inner-voice` → `soulwave`. On first launch Soulwave copies sessions and
settings from the old database once (`migrateLegacy`, unit-tested) and leaves the old one untouched.

```ts
PracticeSession { id; startedAt; endedAt; durationSec; mode; module?: ModuleId; activity;
                  planItemId?; metrics: Record<string, …> }          // summaries only, no audio

CheckIn  { id; at; voiceComfort: 'comfortable'|'tired'|'hoarse'|'pain';   // shipped
           energy?: 1..5; kind?: 'morning'|'main'|'post'|'ad-hoc'; minutesAvailable?; note? }

Journey  { id: 'me'; startDate; restWeekday: 0..6; practiceDayIndex: 1..156;
           contentPackVersion; timezone }

DailyPlan { date; practiceDay: number; restDay: boolean;
            ritual: PlanItem[]; main: PlanItem[]; safety: { vocalPaused; reason? };
            engineVersion; createdAt }
PlanItem  { id; slot: 'ritual'|'main'; itemId; module; order; minutes;
            status: 'planned'|'done'|'skipped'|'removed-by-safety'; reason: string }

SkillState     { skillId; estimate 0..1; confidence 0..1; lastPracticedAt; nextDueAt; reps }
ModuleProgress { module; minutesTotal; itemsCompleted; lastAt }
JournalEntry   { id; at; text; tags; module?; recordingId? }
Recording      { id; createdAt; durationSec; mimeType; module?; journalId?; encrypted }
RecordingBlob  { id; data: Blob }                    // optional AES-GCM with a passphrase
Song           { id; title; chordPro: string; key?; capo?; bpm?; inspirations?; userProvided: true }
```

Backup: Log → *Export backup* writes sessions, settings, check-ins and attempts as JSON
(`soulwave/backup@2`; v0.2 wrote `@1`). Log → *Restore backup* (`importBackup`) accepts both, checks
every row before writing, rejects a damaged file without changing anything, then writes all tables
in one transaction, merging by id. A lesson's Log row is rewritten after every attempt (same id), so
closing the app mid-lesson loses nothing.

---

## 7. Audio processing pipeline

Unchanged from v0.1 and verified by tests; extended with output voices for the new modules.

```
getUserMedia({ echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:1 })
  → MediaStreamSource → high-pass (voice 60 Hz / guitar 50 Hz)
  → AudioWorklet "frame-tap" (ring buffer; 2048 voice / 4096 guitar; hop 1024 ≈ 21 ms)
  → main thread: RMS gate → MPM (Pitchy) → clarity & range gates
  → tracker: onset (2 frames) · release (3) · leap guard (>1000 ¢ needs 3 frames) · median (5)
  → note mapping (A4 configurable) → UI (rAF) + session metrics
Output graph: reference tones · metronome (look-ahead scheduler) · drones (module 7/8) → destination
Recording (opt-in): MediaRecorder on the same stream
Safety hook: every vocal player checks the gate before opening the mic and stops at once when a
             pain/hoarseness check-in arrives (implemented in the Voice screen).
```

iOS handling: context resumed inside the tap; `navigator.audioSession.type = 'play-and-record'`
while any mic is open, `'playback'` from every `resume()` and when the last mic closes (so the
silent switch does not mute references or the metronome; not yet verified on the iPhone); all
reference sound goes through cached piano/guitar notes (LRU 24, prefetched during feedback).
The pipeline design for v0.3+ is in `AUDIO_ENGINE_V2.md`.
Headphones are recommended whenever a drone or reference plays while the mic listens.

---

## 8. Adaptive practice engine

Rule-based, deterministic, explainable. Pure function:

```
buildDailyPlan(journey, week, contentPack, skillStates, history, checkIn, safety, prefs, engineVersion)
  → DailyPlan { ritual: PlanItem[] (≤ 15 min), main: PlanItem[] (≤ 60 min), notes[] }
```

**Adaptation inputs** (as required): **progress** (skill estimates, completions, checkpoint
results), **energy** (1–5 from the check-in), **vocal comfort** (comfortable / tired / hoarse / pain).

Pipeline

1. **Calendar** — rest day ⇒ empty plan. Practice day ⇒ next practice-day index.
2. **Hard constraints** (cannot be traded off):
   1. **Vocal safety gate** (§9): pain or hoarseness ⇒ every item with `requiresVoice` is removed
      (status `removed-by-safety`), including ritual steps. No vocal substitute is inserted.
   2. **Time budgets:** ritual ≤ 15 min, main ≤ 60 min. Missed days are never added on top.
   3. **Vocal-load budget:** limits from `CurriculumWeek.vocalBudget`; a *tired* voice uses the
      content's lighter limit. (No default numbers are invented: until the research supplies them,
      only the safety gate and time budgets apply.)
3. **Candidates** — the week's ritual pool and main blocks, due reviews, unfinished items.
4. **Scoring** (soft) — due-ness (spaced repetition), weakness in *measured* skills only, the
   week's module balance, `energyFit` vs reported energy, variety, preferences.
5. **Assembly** — fill each block of the week template in order; if the gate removed vocal
   blocks, fill with eligible non-vocal items from the same week (guitar, theory reading,
   listening ear training, rhythm tapping, nada listening). If not enough exist, the session is
   simply shorter — never padded with vocal work.
6. **Explanation** — each item carries a plain-language `reason`.

Progress model: measured skills update an `estimate` (exponential moving average of normalised
metrics) and a `nextDueAt`; advancement criteria come from `CurriculumWeek.progression`.
Unscored modules (1, 2, 7, 8) advance by completion only and are never ranked.

Tests (planned): a 156-day simulation with fixtures asserting budgets are never exceeded, rest
days stay empty, and a paused day contains zero vocal items.

---

## 9. Vocal safety policy

**Implemented in v0.2** — `src/safety/vocalSafety.ts` (10 unit tests) + voice check-in UI.

| Situation | Behaviour |
|---|---|
| No check-in | Everything available (prototype behaviour preserved). |
| *Comfortable* | Normal plan. |
| *A bit tired* | Vocal work allowed; the engine applies the content's lighter vocal budget; UI reminds to stop if anything changes. |
| **Hoarse** or **Painful** | **All vocal exercises pause** — singing, humming, lip trills, straw/SOVT work, toning, chanting, mantra singing, sight-singing, call-and-response. The app does **not** recommend humming or any other vocal alternative. Non-vocal practice remains (guitar, rhythm tapping, listening, theory reading). |
| Reported **during** a vocal session | The microphone session stops immediately and is saved; the start button is replaced by "Vocal practice paused". |
| Pause ends | Only when you report *comfortable* or *tired* in a new check-in. The clock never lifts it. |
| Persistent report | After 14 consecutive days (configurable; to be aligned with your research reports) the advice becomes prominent: see a doctor (ENT) or voice therapist. From the first day the notice says to seek help if it is severe, recurring or lasts more than two weeks. |
| Header | A "Voice resting" indicator is visible on every screen while paused. |

Scope: self-report only. Soulwave does not detect, infer or diagnose vocal conditions from audio.

*Change from v0.1:* the earlier draft said the engine would prefer "humming / breath / guitar-only
items" when discomfort was reported. That is replaced by the full vocal pause above.

---

## 10. Development roadmap

| Milestone | Scope | Effort (focused hours) |
|---|---|---|
| M0 — Prototype ✅ | Pitch, tuner, metronome, local log, PWA | done |
| M0.2 — Rename & safety ✅ | Soulwave rename + data migration, voice check-in, vocal safety gate | done |
| M0.3 — Listen & Repeat + stabilization ✅ | interactive-teacher slice (Mode A), 15 audit fixes, backup restore, project skills | done |
| M1 — Device hardening | Real mic on MacBook & iPhone (Safari + installed PWA), audio-session edge cases, Playwright WAV E2E, detector benchmark on your recordings | 20–30 h |
| M2 — Content pipeline & journey | zod schema, NotebookLM adapter, review report, content packs; journey calendar (6 days, rest day); Today screen; engine v1 with §8 tests | 45–65 h |
| M3 — Session runner, Ritual & Liberation | guided-steps player, breath pacer, drone v1, unscored exploration view, journal, private recording | 40–60 h |
| M4 — Vocal Academy, Ear Training & Rhythm | pitch matching, range assessment, ear-trainer, rhythm tapper with latency calibration | 50–70 h |
| M5 — Theory & Sight Reading | abcjs notation, quiz engine, sight-singing with pitch feedback | 40–60 h |
| M6 — Acoustic Guitar | chord diagrams, change drill, strumming patterns | 30–45 h |
| M7 — Mantra & Nada Yoga | drone v2, repetition counter, mantra text views, listening sessions | 25–40 h |
| M8 — Creative Studio & Songs | ChordPro sheets, transpose/loop, improvisation over drone, recordings | 40–60 h |
| M9 — Progress & polish | dashboard across modules, engine v2, accessibility review (backup/restore done in v0.3) | 25–35 h |

Total ≈ **320–470 focused hours** (previously 210–300; the eight modules add notation, ear
training, guitar drills, drones and the session runner). Content import (M2) unblocks every later
milestone, so it comes first once the NotebookLM export format is known.

---

## 11. Testing strategy

| Layer | What | How |
|---|---|---|
| Unit — DSP | note math, MPM on synthetic voice/guitar, tracker, metrics, metronome | Vitest ✅ |
| Unit — safety | pause on pain/hoarseness, no auto-lift, non-vocal still allowed, persistence advice | Vitest ✅ (10 tests) |
| Unit — storage | repository, check-ins, attempts, legacy migration, backup restore (valid / damaged / merge) | Vitest + fake-indexeddb ✅ |
| Unit — audio engine | iOS audio session per mic state, note cache, prefetch (fake AudioContext) | Vitest ✅ |
| Unit — lesson | analysis through the real detector, feedback, adaptive rules, listen timing | Vitest ✅ |
| Unit — engine | 156-day simulation: budgets, rest days, zero vocal items when paused, determinism | Vitest (M2) |
| Content | every pack validated by the zod schema in CI; safety fields mandatory | Vitest (M2) |
| Accuracy benchmark | gross pitch errors & cents error on your labelled recordings, MPM vs YIN | local script (M1) |
| End-to-end | mic → note; tuner; metronome; check-in pause; log | Playwright + fake-mic WAV; `?source=test` for manual |
| Device matrix | iPhone Safari & PWA, MacBook Safari & Chrome, headphones on/off, silent switch, interruptions | manual each milestone |
| Accessibility | contrast (AA verified), VoiceOver, reduced motion, text scaling | axe-core + manual |
| Offline / update | airplane mode, update banner | manual |

---

## 12. Known technical limitations

1. **Monophonic only** — no chord recognition; strummed chords give meaningless single-pitch readings.
2. **Singing + guitar together is unreliable** for analysis; modules keep them apart or rely on timing.
3. **Chord-change feedback** is timing/self-report based, not verification of the chord played.
4. **No emotional, psychological or energetic inference** — no detection of trauma, blockages,
   chakras or "energy" from audio. Liberation, ritual, mantra and nada work are guidance, not assessment.
5. **No medical diagnosis.** Check-ins are self-reports used only to pause or lighten vocal work.
6. **Mantra pronunciation and nada (inner sound) experience are not measured.**
7. **Drones are synthesised** approximations, not sampled tanpura/shruti box/harmonium.
8. **Tap timing** depends on touch/display latency (≈10–40 ms); a per-device calibration is planned.
9. **Octave errors** remain possible with breathy, very low or fry phonation.
10. **Latency** ≈ 60–90 ms visual — fine for feedback, not for live vocal effects.
11. **Phone microphones** may keep some processing despite the request to disable it.
12. **iOS PWA constraints** — permission re-prompts, background audio stops, output routing changes.
13. **Storage eviction** — install to Home Screen and use export backups.
14. **Measurement ≠ artistry** — cents accuracy is one narrow dimension; wording avoids judging expression.

---

## 13. Estimated development & operating costs

Operating costs (no paid services): hosting on GitHub Pages / Cloudflare Pages / Netlify free tier
**$0**; backend, APIs, analytics **$0** (none); audio processing **$0** (on-device); optional custom
domain ~$10–20/year; Apple Developer Program only if a native app is ever built ($99/year). All
planned libraries are free (MIT/Apache; Essentia.js AGPL if ever used).

Development: ≈ 320–470 focused hours (§10). Built with Claude Code: your time plus your existing
subscription. Commissioned from a freelancer instead: roughly €16k–€47k at €50–100/h, excluding
curriculum and content work.

---

## 14. Prototype status & test reports

### Current prototype (v0.3.0) → future module mapping

| Screen | Becomes part of | Status |
|---|---|---|
| Voice (pitch, target, trace, steadiness, range) + voice check-in | Vocal Academy (+ safety gate for all vocal modules) | working |
| Lesson — Listen & Repeat | Vocal Academy, Ear Training | working (synthetic + browser verified) |
| Tuner | Acoustic Guitar | working |
| Rhythm (metronome) | Ear Training & Rhythm, Acoustic Guitar | working |
| Log (with export and restore) | Progress | working |
| Settings (A4, input, privacy, limitations) | Settings | working |

### v0.3 test report (2026-12-07)

* `npm test`: **158 / 158 passing** (v0.2: 83, v0.2 + lesson: 109). Type-check and production build clean.
* Browser (Chromium, simulated student): lesson −28¢ → −27¢ and +4¢ → +4¢; lesson kept after a reload
  mid-lesson; export → clear → restore; damaged backup refused; no console errors.
  See `docs/AUDIO_VALIDATION_REPORT.md`.
* Not verified: real microphone, iPhone, silent switch, latency.

### v0.2 test report (2026-12-05)

* `npm test`: **83 / 83 passing** (70 from v0.1 + 10 safety + 3 storage/migration). Type-check and
  production build clean.
* Browser checks of the rename, check-in flow, pause/resume, mid-session stop and screenshots:
  see the README and `docs/screenshots/`.

### v0.1 test report (2026-12-05)

Automated: 70/70. End-to-end in Chromium with the built-in test tone through the real worklet:

| Check | Expected | Measured |
|---|---|---|
| Voice notes (A3 +6, C4 −14, E4 +3, D4 +22, C4 0, G3 −8 ¢) | same | C4 −14.5, E4 +3.0, D4 +23, C4 −0.5, G3 −8.5 ¢ |
| Steadiness with ±18 ¢ vibrato | ≈ 12.7 ¢ | ±12 ¢ |
| Session range | G3–E4 | G3–E4 |
| Tuner (E2 −18, A2 +9, D3 −4, G3 +2, B3 −11, E4 +1 ¢) | same | identical; ✓ only on D3 G3 E4 |
| Metronome 72 BPM | 0.833 s | 0.831 s (visual, ±1 frame) |
| Log persistence, export, offline precache, update banner | — | ✓ |

Not yet verified (needs your devices): real microphone on MacBook and iPhone, iOS
audio routing, accuracy on real voice and guitar recordings.
