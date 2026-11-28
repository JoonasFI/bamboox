// Undo and redo: a list of earlier states of the design.

/** Changes arriving closer together than this belong to one edit (a slider drag). */
export const COALESCE_MS = 500;
const MAX_STEPS = 100;

/**
 * Keeps the states a design went through. States are compared and stored as JSON,
 * so they must be plain data.
 */
export class History<T> {
  private past: string[] = [];
  private future: string[] = [];
  private present: string;
  /** When the present state was last changed by `record`; -Infinity closes the edit. */
  private lastChange = -Infinity;

  constructor(initial: T) {
    this.present = JSON.stringify(initial);
  }

  /** Forgets everything and starts from `state`: a new or newly opened design. */
  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.present = JSON.stringify(state);
    this.lastChange = -Infinity;
  }

  /**
   * Notes the current state. A state equal to the present one is ignored; one that
   * follows the previous change quickly replaces it, so a drag is a single step.
   */
  record(state: T, now: number): void {
    const next = JSON.stringify(state);
    if (next === this.present) return;
    const continuesEdit = now - this.lastChange < COALESCE_MS;
    if (!continuesEdit) {
      this.past.push(this.present);
      if (this.past.length > MAX_STEPS) this.past.shift();
    }
    this.present = next;
    this.future = [];
    this.lastChange = now;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Steps back; returns the state to show, or null when there is nothing to undo. */
  undo(): T | null {
    const previous = this.past.pop();
    if (previous === undefined) return null;
    this.future.push(this.present);
    return this.moveTo(previous);
  }

  /** Steps forward again; null when nothing was undone. */
  redo(): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.present);
    return this.moveTo(next);
  }

  private moveTo(state: string): T {
    this.present = state;
    // The next change starts a new step even if it comes right away.
    this.lastChange = -Infinity;
    return JSON.parse(state) as T;
  }
}
