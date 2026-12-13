/**
 * On a long-lived server, keep unfinished plans moving even if nobody has the
 * page open. Each pass advances every running plan by one step; the plan's
 * own lease stops two passes (or a pass and a page poll) from overlapping.
 * On serverless hosts this never runs and the watching page drives the job.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.HEWN_SWEEPER === "0") return;
  const g = globalThis as unknown as { __hewnSweeper?: ReturnType<typeof setInterval> };
  if (g.__hewnSweeper) return;
  let busy = false;
  g.__hewnSweeper = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const { sweep } = await import("./lib/ai/pipeline");
      await sweep();
    } catch (err) {
      console.error("[hewn] sweeper pass failed", err);
    } finally {
      busy = false;
    }
  }, 5000);
  g.__hewnSweeper.unref?.();
}
