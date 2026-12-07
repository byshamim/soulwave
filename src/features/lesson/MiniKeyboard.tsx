// A playable keyboard covering the comfortable range (the first piece of the virtual piano).
import { midiToName } from '../../music/notes';

const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlack = (m: number) => BLACK.has(((m % 12) + 12) % 12);

export function MiniKeyboard({ low, high, selected, onPress }: { low: number; high: number; selected: number; onPress(midi: number): void }) {
  // Start and end on white keys so black keys have neighbours.
  const lo = isBlack(low) ? low - 1 : low;
  const hi = isBlack(high) ? high + 1 : high;
  const notes = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const whites = notes.filter((m) => !isBlack(m));
  const w = 100 / whites.length;
  return (
    <div className="keys" role="group" aria-label="Keyboard: tap a key to hear the note and choose it as the starting note">
      {notes.map((m) => {
        const black = isBlack(m);
        const inRange = m >= low && m <= high;
        const left = black ? (whites.filter((x) => x < m).length * w) - w * 0.3 : whites.indexOf(m) * w;
        const name = midiToName(m).label;
        return (
          <button
            key={m}
            type="button"
            className={`key ${black ? 'black' : 'white'} ${m === selected ? 'is-selected' : ''}`}
            style={{ left: `${left}%`, width: `${black ? w * 0.6 : w}%` }}
            disabled={!inRange}
            aria-label={name}
            aria-pressed={m === selected}
            onClick={() => onPress(m)}
          >
            {!black && (m % 12 === 0 || m === selected) ? <span>{name}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
