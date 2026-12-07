/**
 * Holds at most one open input session. close() while open() is still waiting (e.g. for the
 * microphone permission) cancels it: the session that arrives late is stopped at once.
 */
export class SessionSlot<S extends { stop(): void }> {
  session: S | null = null;
  private generation = 0;

  /** Resolves true when the session is open, false when it was cancelled. Start errors pass through. */
  async open(start: () => Promise<S>): Promise<boolean> {
    if (this.session) return true;
    const my = ++this.generation;
    const s = await start();
    if (my !== this.generation) {
      s.stop();
      return false;
    }
    this.session = s;
    return true;
  }

  close(): void {
    this.generation++;
    this.session?.stop();
    this.session = null;
  }
}
