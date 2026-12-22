/** Durable Object storage implementations of the runtime's two store interfaces. */
import {
  MAX_NOTES_CHARS,
  isSafeId,
  type MemoryStore,
  type SessionStore,
} from "@wazootech/computer";

/** DurableStores is the pair of stores the answerer needs. */
export interface DurableStores {
  readonly memory: MemoryStore;
  readonly sessions: SessionStore;
}

/** createDurableStores creates the tables and returns stores backed by one Durable Object. */
export function createDurableStores(ctx: DurableObjectState): DurableStores {
  ctx.storage.sql.exec(
    "CREATE TABLE IF NOT EXISTS notes (person_id TEXT PRIMARY KEY, notes TEXT NOT NULL)",
  );
  ctx.storage.sql.exec(
    "CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, session_id TEXT NOT NULL)",
  );

  const memory: MemoryStore = {
    async load(personId: string): Promise<string> {
      if (!isSafeId(personId)) return "";
      const row = ctx.storage.sql
        .exec("SELECT notes FROM notes WHERE person_id = ?", personId)
        .toArray()[0] as { notes: string } | undefined;
      return row?.notes.slice(0, MAX_NOTES_CHARS) ?? "";
    },
    async save(personId: string, notes: string): Promise<void> {
      if (!isSafeId(personId)) return;
      ctx.storage.sql.exec(
        "INSERT INTO notes (person_id, notes) VALUES (?, ?) ON CONFLICT(person_id) DO UPDATE SET notes = excluded.notes",
        personId,
        notes.trim().slice(0, MAX_NOTES_CHARS),
      );
    },
  };

  const sessions: SessionStore = {
    get(key: string): string | undefined {
      const row = ctx.storage.sql
        .exec("SELECT session_id FROM sessions WHERE key = ?", key)
        .toArray()[0] as { session_id: string } | undefined;
      return row?.session_id;
    },
    set(key: string, sessionId: string): void {
      ctx.storage.sql.exec(
        "INSERT INTO sessions (key, session_id) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET session_id = excluded.session_id",
        key,
        sessionId,
      );
    },
  };

  return { memory, sessions };
}
