/**
 * The history store backed by local Markdown files: `<directory>/<person>/<year>-<month>.md`, one
 * list item per exchange. People can read and search the files with ordinary tools. They are
 * personal data, so keep the directory out of git.
 */
import { appendFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isSafeId } from "./file-stores.ts";
import {
  type HistoryEntry,
  type HistoryStore,
  mayShow,
  selectEntries,
  toSummary,
} from "./history.ts";
import { createKeyedQueue } from "./keyed-queue.ts";

const MONTH_FILE = /^\d{4}-\d{2}\.md$/u;
const ENTRY = /^- (\S+) \| (public|private) \| (\S+) \| (\S+) \| (.*)$/u;
const code = (error: unknown): string | undefined => (error as { code?: string }).code;

function toLine({ at, audience, conversationId, link, summary }: HistoryEntry): string {
  const where = encodeURIComponent(conversationId);
  const source = link === undefined || /\s/u.test(link) ? "-" : link;
  return `- ${at.toISOString()} | ${audience} | ${where} | ${source} | ${toSummary(summary)}\n`;
}

/** Reads the entries in one file. Lines a person added by hand in another form are skipped. */
function parse(text: string): HistoryEntry[] {
  return text.split(/\r?\n/u).flatMap((row) => {
    const [, at = "", audience, where = "", link = "-", summary = ""] = ENTRY.exec(row) ?? [];
    if (Number.isNaN(Date.parse(at))) return [];
    return {
      at: new Date(at),
      audience: audience === "public" ? "public" : "private",
      conversationId: decodeURIComponent(where),
      summary,
      ...(link === "-" ? {} : { link }),
    };
  });
}

/** createFileHistoryStore keeps each person's history in a folder of monthly Markdown files. */
export function createFileHistoryStore(directory: string): HistoryStore {
  // One task per person at a time, so nothing is written behind a request to forget.
  const queue = createKeyedQueue();

  function folder(personId: string): string {
    if (!isSafeId(personId)) throw new Error("unsafe person id");
    return join(directory, personId);
  }

  /** Lists a person's month files, newest first. */
  async function months(path: string): Promise<string[]> {
    try {
      const names = await readdir(path);
      return names.filter((name) => MONTH_FILE.test(name)).toSorted((a, b) => (a < b ? 1 : -1));
    } catch (error) {
      if (code(error) === "ENOENT") return [];
      throw error;
    }
  }

  return {
    append: (personId, entry) =>
      queue.run(personId, async () => {
        const path = folder(personId);
        const month = entry.at.toISOString().slice(0, 7);
        const file = join(path, `${month}.md`);
        await mkdir(path, { recursive: true });
        await writeFile(file, `# ${month}\n\n`, { flag: "wx" }).catch((error: unknown) => {
          if (code(error) !== "EEXIST") throw error;
        });
        await appendFile(file, toLine(entry));
      }),
    find: (personId, query) =>
      queue.run(personId, async () => {
        const path = folder(personId);
        const found: HistoryEntry[] = [];
        for (const name of await months(path)) {
          found.push(...parse(await readFile(join(path, name), "utf8")));
          const enough = found.filter((entry) => mayShow(entry, query.conversationId)).length;
          // The newest entries are in the newest files; only a search needs all of them.
          if (query.words === undefined && enough >= query.limit) break;
        }
        return selectEntries(found, query);
      }),
    forget: (personId) =>
      queue.run(personId, () => rm(folder(personId), { recursive: true, force: true })),
  };
}
