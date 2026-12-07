// In-memory Storage doubles: MemoryStorage behaves, FailingStorage refuses
// writes, and ThrowingStorage refuses reads too (the blocked-site-storage
// case, where even touching the key throws).
export class MemoryStorage {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
}

export class FailingStorage {
  getItem(): string | null {
    return null;
  }

  setItem(): void {
    throw new Error("quota exceeded");
  }

  removeItem(): void {
    throw new Error("quota exceeded");
  }

  get length(): number {
    return 0;
  }

  key(): string | null {
    return null;
  }
}

export class ThrowingStorage {
  getItem(): string | null {
    throw new Error("access denied");
  }

  setItem(): void {
    throw new Error("access denied");
  }

  removeItem(): void {
    throw new Error("access denied");
  }

  get length(): number {
    throw new Error("access denied");
  }

  key(): string | null {
    throw new Error("access denied");
  }
}
