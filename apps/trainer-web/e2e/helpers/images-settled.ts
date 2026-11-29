import type { Page } from "@playwright/test";

/**
 * Z14-55 (D-W14-56): count broken `<img>` elements only after they have settled.
 *
 * Exercise thumbnails mount their `<img>` near the viewport and may look the drawing up by id
 * first, so a screenshot can catch an image that is still downloading. That is not broken. This
 * waits (bounded, default 10 s) until every `<img>` on the page is `complete`, awaits `decode()`
 * where it resolves, then counts `naturalWidth === 0` as broken. An image still not `complete`
 * at the timeout counts as broken, so a hang still fails. A really failed image has
 * `complete === true` and `naturalWidth === 0` and is counted exactly as before.
 *
 * `visibleOnly` limits both the wait and the count to images inside the viewport, for specs that
 * only ever counted those (a lazy image below the fold has not started).
 */
export async function brokenImageCount(
  page: Page,
  timeoutMs = 10_000,
  options: { visibleOnly?: boolean } = {},
): Promise<number> {
  return page.evaluate(
    async ({ timeout, visibleOnly }) => {
      const deadline = Date.now() + timeout;
      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const images = () =>
        [...document.querySelectorAll("img")].filter((img) => {
          if (!visibleOnly) return true;
          const box = img.getBoundingClientRect();
          return box.bottom > 0 && box.top < window.innerHeight && box.width > 0;
        });
      while (Date.now() < deadline && images().some((img) => !img.complete)) {
        await sleep(100);
      }
      const left = () => Math.max(0, deadline - Date.now());
      await Promise.all(
        images()
          .filter((img) => img.complete && img.naturalWidth > 0)
          .map((img) => Promise.race([img.decode().catch(() => undefined), sleep(left())])),
      );
      return images().filter((img) => !img.complete || img.naturalWidth === 0).length;
    },
    { timeout: timeoutMs, visibleOnly: options.visibleOnly === true },
  );
}
