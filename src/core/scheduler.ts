export type Job = { id: string; run: () => void | Promise<void> }

const HOUR = 3_600_000

/** Runs every job now (catch-up) then every hour while the app is open. Never assumes the app ran in between. */
export function startScheduler(jobs: Job[], everyMs = HOUR) {
  const runAll = async () => {
    for (const job of jobs) {
      try {
        await job.run()
      } catch (e) {
        console.error(`[job ${job.id}]`, e)
      }
    }
  }
  void runAll()
  return setInterval(runAll, everyMs)
}
