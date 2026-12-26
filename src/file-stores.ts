/**
 * Stores backed by local files: the zero-setup default. Notes are one Markdown file per person;
 * sessions are one JSON file. Both are runtime state, so keep their directory out of git.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { MAX_NOTES_CHARS, type MemoryStore } from "./memory.ts";

/** SessionStore remembers which agent session each conversation is in. */
export interface SessionStore {
  get(key: string): string | undefined;
  set(key: string, sessionId: string): void;
}

/** isSafeId is true for an id that can name a file without escaping its directory. */
export function isSafeId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/u.test(id);
}

/** createFileMemoryStore keeps each person's notes in `<directory>/<id>.md`. */
export function createFileMemoryStore(directory: string): MemoryStore {
  const path = (id: string): string => {
    if (!isSafeId(id)) throw new Error("unsafe person id");
    return join(directory, `${id}.md`);
  };
  return {
    async load(personId) {
      try {
        return (await readFile(path(personId), "utf8")).slice(0, MAX_NOTES_CHARS);
      } catch (error) {
        // Only a missing file means no notes. Any other failure must not look like a new person.
        if ((error as { code?: string }).code === "ENOENT") return "";
        throw error;
      }
    },
    async save(personId, notes) {
      const file = path(personId);
      await mkdir(directory, { recursive: true });
      await writeFile(file, `${notes.trim().slice(0, MAX_NOTES_CHARS)}\n`, "utf8");
    },
  };
}

type SessionFile = Record<string, { session_id: string; updated_at: string }>;

/** createFileSessionStore keeps every session id in one JSON file. Losing it costs continuity. */
export function createFileSessionStore(
  file: string,
  log: (...parts: unknown[]) => void,
): SessionStore {
  const read = (): SessionFile => {
    try {
      return JSON.parse(readFileSync(file, "utf8")) as SessionFile;
    } catch {
      return {};
    }
  };
  return {
    get: (key) => read()[key]?.session_id,
    set(key, sessionId) {
      try {
        // Bun on Windows refuses to create a folder that exists, even with recursive.
        if (!existsSync(dirname(file))) mkdirSync(dirname(file), { recursive: true });
        const all = read();
        all[key] = { session_id: sessionId, updated_at: new Date().toISOString() };
        writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`, "utf8");
      } catch (error) {
        log(`could not persist the session for ${key}: ${String(error)}`);
      }
    },
  };
}
