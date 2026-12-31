export interface HistoryOptions {
  depth?: number;
  maxBytes?: number;
}

/** A single timeline keeps redo within the same byte budget as undo.
 * Only normalized JSON deltas survive a commit, never callbacks or requests. */
export class CommandHistory<T> {
  readonly #depth: number;
  readonly #maxBytes: number;
  readonly #entries: Uint8Array[] = [];
  #cursor = 0;
  // A checkpoint is a boundary between commands. -1 means it is unreachable.
  #checkpoint = 0;
  markClean() {
    this.#checkpoint = this.#cursor;
  }
  get dirty() {
    return this.#checkpoint !== this.#cursor;
  }
  #bytes = 0;

  constructor({
    depth = 100,
    maxBytes = 16 * 1024 * 1024,
  }: HistoryOptions = {}) {
    for (const n of [depth, maxBytes])
      if (!Number.isSafeInteger(n) || n < 0)
        throw new RangeError(
          "History limits must be non-negative safe integers",
        );
    this.#depth = depth;
    this.#maxBytes = maxBytes;
  }
  // Opaque identity for transient UI state. Entries become collectible on eviction.
  get token(): object | undefined {
    return this.#entries[this.#cursor - 1];
  }
  get state() {
    return {
      canUndo: this.#cursor > 0,
      canRedo: this.#cursor < this.#entries.length,
      bytes: this.#bytes,
    };
  }
  clear() {
    this.#checkpoint = this.dirty ? -1 : 0;
    this.#entries.length = 0;
    this.#cursor = this.#bytes = 0;
  }
  push(command: T, requireUndo = false) {
    if (!this.#depth) {
      if (requireUndo) throw new Error("This action requires undo history.");
      this.#checkpoint = -1;
      return false;
    }
    const bytes = new TextEncoder().encode(JSON.stringify(command));
    if (bytes.length > this.#maxBytes) {
      if (requireUndo) throw new Error("This action exceeds the undo budget.");
      // An undo must never jump across an edit we can't reverse.
      this.clear();
      this.#checkpoint = -1;
      return true;
    }
    if (this.#checkpoint > this.#cursor) this.#checkpoint = -1;
    for (const discarded of this.#entries.splice(this.#cursor))
      this.#bytes -= discarded.length;
    this.#entries.push(bytes);
    this.#bytes += bytes.length;
    while (this.#entries.length > this.#depth || this.#bytes > this.#maxBytes) {
      this.#bytes -= this.#entries.shift()!.length;
      if (this.#checkpoint >= 0) this.#checkpoint--;
    }
    this.#cursor = this.#entries.length;
    return false;
  }
  step(direction: "undo" | "redo"): T | undefined {
    const index = direction === "undo" ? this.#cursor - 1 : this.#cursor;
    const entry = this.#entries[index];
    if (!entry) return;
    const command = JSON.parse(new TextDecoder().decode(entry)) as T;
    this.#cursor += direction === "undo" ? -1 : 1;
    return command;
  }
}
