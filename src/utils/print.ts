/**
 * Print an HTML document using a hidden same-origin iframe.
 * Works cleanly inside Electron (even with setWindowOpenHandler locked down)
 * and avoids popup blockers in standard web browsers.
 */
export function printHtmlDocument(html: string): boolean {
  if (typeof document === "undefined") return false;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      iframe.parentNode?.removeChild(iframe);
    } catch {
      /* ignore */
    }
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    try {
      win.addEventListener("afterprint", cleanup, { once: true });
      win.focus();
      win.print();
    } catch {
      cleanup();
      return;
    }
    // Fallback cleanup if afterprint does not fire in headless/Electron contexts
    window.setTimeout(cleanup, 60_000);
  };

  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
  } else {
    iframe.srcdoc = html;
  }
  return true;
}
