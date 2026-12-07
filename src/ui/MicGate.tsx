// Shared start/stop control + privacy notice + permission error help.
import type { InputStatus } from '../audio/usePitchInput';
import type { InputSource } from '../audio/engine';

interface Props {
  status: InputStatus;
  error: { message: string; kind: string } | null;
  source: InputSource;
  onStart(): void;
  onStop(): void;
  startLabel: string;
}

export function MicGate({ status, error, source, onStart, onStop, startLabel }: Props) {
  const listening = status === 'listening';
  return (
    <div className="mic-gate">
      <button
        type="button"
        className={`primary-btn ${listening ? 'is-on' : ''}`}
        onClick={listening ? onStop : onStart}
        disabled={status === 'starting'}
        aria-pressed={listening}
      >
        <span className="dot" aria-hidden="true" />
        {status === 'starting' ? 'Starting…' : listening ? 'Stop & save' : startLabel}
      </button>
      {source === 'test' && <p className="hint">Input: built-in test tone (change in Settings).</p>}
      {status === 'idle' && source === 'mic' && (
        <p className="hint">
          Listens only while this is on. Sound is analysed on this device — nothing is recorded or uploaded.
        </p>
      )}
      {status === 'error' && error && (
        <div className="notice" role="alert">
          <strong>{error.message}</strong>
          {error.kind === 'denied' && (
            <p>
              iPhone: Settings → Safari → Microphone → Allow (or the “aA” menu → Website Settings). Mac: System
              Settings → Privacy &amp; Security → Microphone. Then try again.
            </p>
          )}
          {error.kind === 'insecure' && <p>Open the app over https:// (or on localhost) to use the microphone.</p>}
          {error.kind === 'not-found' && <p>Connect or enable a microphone and try again.</p>}
        </div>
      )}
    </div>
  );
}
