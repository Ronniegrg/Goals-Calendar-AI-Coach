import { useCallback, useEffect, useRef, useState } from "react";

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number; disallowReturnToOpener?: boolean }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export interface OpenPopoutOptions {
  width?: number;
  height?: number;
  title?: string;
  padding?: number;
}

function syncThemeToPopout(targetDoc: Document) {
  const srcHtml = document.documentElement;
  targetDoc.documentElement.className = srcHtml.className;
  const dataTheme = srcHtml.getAttribute("data-theme");
  if (dataTheme) {
    targetDoc.documentElement.setAttribute("data-theme", dataTheme);
  } else {
    targetDoc.documentElement.removeAttribute("data-theme");
  }
  const isDark = srcHtml.classList.contains("dark");
  targetDoc.documentElement.style.colorScheme = isDark ? "dark" : "light";
  targetDoc.body.style.backgroundColor = isDark ? "#0b0e18" : "#f8fafc";
  targetDoc.body.style.color = isDark ? "#f8fafc" : "#0f172a";
}

function copyStylesToPopout(targetDoc: Document, padding = 12) {
  // Copy external stylesheets (<link rel="stylesheet">) and inline <style> blocks
  const styleNodes = document.head.querySelectorAll('link[rel="stylesheet"], style');
  styleNodes.forEach((node) => {
    if (node.tagName === "LINK") {
      const linkEl = node as HTMLLinkElement;
      if (!linkEl.href) return;
      const cloned = targetDoc.createElement("link");
      cloned.rel = "stylesheet";
      cloned.href = linkEl.href;
      if (linkEl.crossOrigin) cloned.crossOrigin = linkEl.crossOrigin;
      targetDoc.head.appendChild(cloned);
      return;
    }

    const styleEl = node as HTMLStyleElement;
    const cloned = targetDoc.createElement("style");
    let cssText = styleEl.textContent || "";
    if (!cssText.trim() && styleEl.sheet) {
      try {
        cssText = Array.from(styleEl.sheet.cssRules)
          .map((rule) => rule.cssText)
          .join("\n");
      } catch {
        // Ignore cross-origin stylesheet restrictions
      }
    }
    cloned.textContent = cssText;
    targetDoc.head.appendChild(cloned);
  });

  // Ensure smooth full-height layout & clean scrollbars inside the floating OS window
  const baseStyle = targetDoc.createElement("style");
  baseStyle.textContent = `
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      font-family: inherit;
    }
    body {
      padding: ${Math.max(0, padding)}px;
      box-sizing: border-box;
      overflow-y: auto;
    }
  `;
  targetDoc.head.appendChild(baseStyle);
}

/**
 * Opens a real OS-level floating window via the Document Picture-in-Picture API
 * so users with multiple monitors can drag a live React panel (via createPortal)
 * onto another monitor without losing draft state or using window.open.
 */
export function useDocumentPopout() {
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [popoutError, setPopoutError] = useState<string | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const themeObserverRef = useRef<MutationObserver | null>(null);

  const isSupported =
    typeof window !== "undefined" &&
    typeof window.documentPictureInPicture?.requestWindow === "function";

  const cleanupPopout = useCallback((shouldCloseWindow: boolean) => {
    themeObserverRef.current?.disconnect();
    themeObserverRef.current = null;
    const win = pipWindowRef.current;
    pipWindowRef.current = null;
    if (shouldCloseWindow && win && !win.closed) {
      try {
        win.close();
      } catch {
        // Ignore close errors
      }
    }
    setPipWindow(null);
  }, []);

  const closePopout = useCallback(() => {
    setPopoutError(null);
    cleanupPopout(true);
  }, [cleanupPopout]);

  const openPopout = useCallback(
    async ({ width = 520, height = 720, title = "Study Notes", padding = 12 }: OpenPopoutOptions = {}) => {
      setPopoutError(null);

      // Focus existing floating window if already open
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        try {
          pipWindowRef.current.focus();
        } catch {}
        return true;
      }

      if (!window.documentPictureInPicture?.requestWindow) {
        setPopoutError(
          "Your browser doesn't support floating always-on-top windows here. Click the button to open only this window in Chrome or Edge and drag it to any monitor."
        );
        return false;
      }

      try {
        const win = await window.documentPictureInPicture.requestWindow({
          width,
          height
        });

        win.document.title = title;
        copyStylesToPopout(win.document, padding);
        syncThemeToPopout(win.document);

        // Keep dark/light theme in sync live with the main window
        themeObserverRef.current?.disconnect();
        const observer = new MutationObserver(() => {
          if (!win.closed) {
            syncThemeToPopout(win.document);
          }
        });
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class", "data-theme"]
        });
        themeObserverRef.current = observer;

        win.addEventListener("pagehide", () => {
          cleanupPopout(false);
        });

        pipWindowRef.current = win;
        setPipWindow(win);
        return true;
      } catch (err: any) {
        const msg = String(err?.name || err?.message || "");
        if (/SecurityError|NotAllowedError|top-level|frame/i.test(msg)) {
          setPopoutError(
            "Floating pop-out windows are blocked inside the preview frame. Click \"Open Timer Window\" to open only this Focus Timer on its own so you can drag it to any monitor."
          );
        } else {
          setPopoutError(
            "Could not open the floating window. Click the button to open only this Focus Timer in its own movable window."
          );
        }
        return false;
      }
    },
    [cleanupPopout]
  );

  const clearPopoutError = useCallback(() => {
    setPopoutError(null);
  }, []);

  // Ensure no orphaned OS floating window remains on unmount
  useEffect(() => {
    return () => {
      cleanupPopout(true);
    };
  }, [cleanupPopout]);

  return {
    pipWindow,
    isPoppedOut: Boolean(pipWindow && !pipWindow.closed),
    isSupported,
    popoutError,
    openPopout,
    closePopout,
    clearPopoutError
  };
}
