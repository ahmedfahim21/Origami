import type { ApiApp } from "@/lib/rows";

// Serialize each app independently. Keep the newest full state while a write
// is in flight, including on failure, so a retry never restores old controls.
export function controlWrites(write: (id: string, state: ApiApp["state"]) => Promise<unknown>, report: (err: unknown) => void) {
  const pending = new Map<string, ApiApp["state"]>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const active = new Map<string, Promise<void>>();

  function flush(id: string): Promise<void> {
    clearTimeout(timers.get(id));
    timers.delete(id);
    const writing = active.get(id);
    if (writing) return writing;
    if (!pending.has(id)) return Promise.resolve();
    async function drain() {
      try {
        while (pending.has(id)) {
          const state = pending.get(id)!;
          await write(id, state);
          if (pending.get(id) === state) pending.delete(id);
        }
      } finally { active.delete(id); }
    }
    const task = Promise.resolve().then(drain);
    active.set(id, task);
    return task;
  }

  function queue(id: string, state: ApiApp["state"]) {
    pending.set(id, state);
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => void flush(id).catch(report), 600));
  }
  return { queue, flush, dirty: (id: string) => pending.has(id) };
}
