/** Run once by Next.js when the server starts, before the first request: puts the demo data back. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { keepDemoState } = await import("./lib/mock/persist");
    keepDemoState();
    const { fillDemo } = await import("./lib/mock/demo-fill");
    fillDemo(new Date());
  }
}
