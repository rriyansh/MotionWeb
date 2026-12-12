const FRAME_TIMEOUT_MS = 30_000;

class FrameTimeoutError extends Error {
  constructor() {
    super("Chromium did not capture the frame within 30 seconds.");
    this.name = "FrameTimeoutError";
  }
}

async function captureWithDeadline(session, optimizeForSpeed) {
  let timer;
  try {
    const { data } = await Promise.race([
      session.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        captureBeyondViewport: false,
        optimizeForSpeed,
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new FrameTimeoutError()), FRAME_TIMEOUT_MS);
        timer.unref();
      }),
    ]);
    if (typeof data !== "string" || !data.length) throw new Error("Chromium returned an empty frame.");
    return Buffer.from(data, "base64");
  } finally {
    clearTimeout(timer);
  }
}

export async function createFrameCapture(page, { transparent, signal } = {}) {
  const fallback = () => page.screenshot({
    type: "png", omitBackground: Boolean(transparent), timeout: FRAME_TIMEOUT_MS,
  });
  let session;

  function releaseSession() {
    // The browser owns the session's lifetime. A stalled browser must not hold up fallback.
    const previous = session;
    session = undefined;
    if (previous) void previous.detach().catch(() => {});
  }

  try {
    session = await page.context().newCDPSession(page);
    if (transparent) {
      await session.send("Emulation.setDefaultBackgroundColorOverride", {
        color: { r: 0, g: 0, b: 0, a: 0 },
      });
    }
  } catch (error) {
    releaseSession();
    if (signal?.aborted || page.isClosed()) throw error;
  }

  return async () => {
    signal?.throwIfAborted();
    if (!session) return fallback();
    try {
      // Archive frames are stored without recompression, so keep Chromium's usual PNG compression there.
      return await captureWithDeadline(session, !transparent);
    } catch (error) {
      if (error instanceof FrameTimeoutError || signal?.aborted || page.isClosed()) throw error;
      releaseSession();
      return fallback();
    }
  };
}
