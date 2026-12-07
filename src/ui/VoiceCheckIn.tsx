// Voice check-in + vocal pause notice. Self-report only — never a diagnosis.
import { useState } from 'react';
import type { VoiceComfort } from '../db/db';
import { dayKey } from '../db/sessions';
import { useApp } from './app-context';

const OPTIONS: { value: VoiceComfort; label: string }[] = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'tired', label: 'A bit tired' },
  { value: 'hoarse', label: 'Hoarse' },
  { value: 'pain', label: 'Painful' },
];

const LABEL: Record<VoiceComfort, string> = {
  comfortable: 'comfortable',
  tired: 'a bit tired',
  hoarse: 'hoarse',
  pain: 'painful',
};

export function VoiceCheckIn() {
  const { safety, checkIn } = useApp();
  const [editing, setEditing] = useState(false);
  const latest = safety.latest;
  const checkedInToday = latest !== null && dayKey(latest.at) === dayKey(Date.now());

  const choose = async (v: VoiceComfort) => {
    await checkIn(v);
    setEditing(false);
  };

  const chips = (
    <div className="checkin-options" role="group" aria-label="How does your voice feel right now?">
      {OPTIONS.map((o) => (
        <button key={o.value} type="button" className={`chip ${latest?.voiceComfort === o.value && checkedInToday ? 'is-active' : ''}`} onClick={() => choose(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );

  if (safety.vocalPaused) {
    return (
      <div className="card pause-card" role="status" aria-live="polite">
        <h2>Vocal exercises are paused</h2>
        <p>
          You reported {safety.reason === 'pain' ? 'pain' : 'hoarseness'}
          {safety.daysReported > 1 ? ` (${safety.daysReported} days in a row)` : ''}. Please rest your voice. Soulwave will not offer singing, humming,
          chanting or any other voice exercise until you tell it your voice feels comfortable again.
        </p>
        <p>Guitar, rhythm and listening practice are still available.</p>
        <p className={safety.seekProfessional ? 'advice strong' : 'advice'}>
          {safety.seekProfessional
            ? 'This has lasted a while. Please arrange to see a doctor (ENT) or a voice therapist.'
            : 'If pain or hoarseness is severe, keeps returning, or lasts more than two weeks, please see a doctor (ENT) or a voice therapist.'}
        </p>
        {editing ? (
          chips
        ) : (
          <div className="row">
            <button type="button" className="ghost-btn" onClick={() => setEditing(true)}>
              Update my check-in
            </button>
          </div>
        )}
      </div>
    );
  }

  if (checkedInToday && !editing) {
    return (
      <div className="checkin-summary">
        <span>
          Voice today: <strong>{LABEL[latest.voiceComfort]}</strong>
          {safety.lightDay && ' — keep it gentle and stop if anything changes.'}
        </span>
        <button type="button" className="link-btn" onClick={() => setEditing(true)}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="card checkin">
      <p className="checkin-q">How does your voice feel right now?</p>
      {chips}
    </div>
  );
}
