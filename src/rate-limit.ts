/**
 * A small in-memory rate limiter for a public bot: a gap between one person's questions, a cap
 * per person per hour, and a cap for everyone per hour, so cost stays bounded however many
 * people can reach the bot. State resets when the process restarts, which is acceptable here.
 */
/** RateLimits bounds how often people can ask. */
export interface RateLimits {
  /** Minimum milliseconds between one person's accepted questions. */
  readonly gapMs: number;
  /** Most accepted questions per person per hour. */
  readonly perPersonPerHour: number;
  /** Most accepted questions from everyone per hour. */
  readonly totalPerHour: number;
}

/** Verdict says whether a question may go ahead, and why not. */
export type Verdict =
  | { readonly ok: true }
  /** `notify` is true only for the first refusal in a window, so the bot says so once. */
  | { readonly ok: false; readonly reason: "gap" | "person" | "total"; readonly notify: boolean };

const HOUR_MS = 3_600_000;

/** createRateLimiter tracks requests in memory; state resets on restart. */
export function createRateLimiter(limits: RateLimits) {
  const people = new Map<string, number[]>();
  const refused = new Map<string, number>();
  let everyone: number[] = [];

  const recent = (times: number[], now: number): number[] => times.filter((t) => now - t < HOUR_MS);

  function refuse(id: string, reason: "gap" | "person" | "total", now: number): Verdict {
    const last = refused.get(id);
    const notify = last === undefined || now - last > limits.gapMs;
    if (notify) refused.set(id, now);
    return { ok: false, reason, notify };
  }

  return {
    take(id: string, now: number): Verdict {
      everyone = recent(everyone, now);
      if (everyone.length >= limits.totalPerHour) return refuse(id, "total", now);
      const mine = recent(people.get(id) ?? [], now);
      const lastOne = mine.at(-1);
      if (lastOne !== undefined && now - lastOne < limits.gapMs) return refuse(id, "gap", now);
      if (mine.length >= limits.perPersonPerHour) return refuse(id, "person", now);
      mine.push(now);
      people.set(id, mine);
      everyone.push(now);
      if (people.size > 5000)
        for (const [key, times] of people) if (recent(times, now).length === 0) people.delete(key);
      return { ok: true };
    },
  };
}

/** limitMessage is what the bot says when it refuses a question. */
export function limitMessage(reason: "gap" | "person" | "total"): string {
  if (reason === "gap") return "One moment, I am still catching up. Ask again in a few seconds.";
  if (reason === "person")
    return "You have asked a lot this hour, so I am pausing for a bit. Try again later.";
  return "I am getting a lot of questions right now. Please try again in a little while.";
}
