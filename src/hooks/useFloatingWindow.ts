import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";

export interface FloatingWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
  isMaximized?: boolean;
}

export interface UseFloatingWindowOptions {
  /** Unique key used for z-index stacking and localStorage persistence */
  id: string;
  /** Whether the window is currently open (registers in stacking order when true) */
  isOpen: boolean;
  /** Minimum width/height when resizing */
  minWidth?: number;
  minHeight?: number;
  /** Compute default floating rect for the current viewport */
  getDefaultRect: (viewportW: number, viewportH: number) => FloatingWindowRect;
  /** Optional base z-index for floating windows (stays below readers/lightboxes) */
  baseZIndex?: number;
  /** Whether to lock/maximize height on mobile viewports (< 640px) */
  mobileFullscreen?: boolean;
}

export type ResizeDirection = "e" | "w" | "s" | "se" | "sw";

const STORAGE_PREFIX = "floating_window_state_v1:";
const INTERACTIVE_SELECTOR =
  "button, a, input, textarea, select, label, [role='button'], [contenteditable='true'], [data-no-drag]";

// Shared lightweight stacking manager so multiple floating windows cleanly bring-to-front
let windowOrder: string[] = [];
const orderListeners = new Set<() => void>();

function notifyOrder() {
  orderListeners.forEach((fn) => fn());
}

function registerWindow(id: string) {
  windowOrder = windowOrder.filter((item) => item !== id);
  windowOrder.push(id);
  notifyOrder();
}

function unregisterWindow(id: string) {
  if (!windowOrder.includes(id)) return;
  windowOrder = windowOrder.filter((item) => item !== id);
  notifyOrder();
}

function bringWindowToFront(id: string) {
  if (windowOrder[windowOrder.length - 1] === id) return;
  windowOrder = windowOrder.filter((item) => item !== id);
  windowOrder.push(id);
  notifyOrder();
}

function getWindowZIndex(id: string, baseZIndex: number): number {
  const idx = windowOrder.indexOf(id);
  if (idx === -1) return baseZIndex;
  // Cap relative offset cleanly so floating windows always stay below reader/lightbox modals (z-[65]+)
  return Math.min(baseZIndex + idx, baseZIndex + 9);
}

function getViewport() {
  if (typeof window === "undefined") {
    return { w: 1280, h: 800 };
  }
  return { w: window.innerWidth, h: window.innerHeight };
}

function clampRect(
  rect: FloatingWindowRect,
  minWidth: number,
  minHeight: number,
  vpW: number,
  vpH: number
): FloatingWindowRect {
  const safeMaxW = Math.max(260, vpW - 12);
  const safeMaxH = Math.max(220, vpH - 12);
  const width = Math.max(Math.min(minWidth, safeMaxW), Math.min(rect.width, safeMaxW));
  const height = Math.max(Math.min(minHeight, safeMaxH), Math.min(rect.height, safeMaxH));

  // Keep the header fully reachable and at least 100px horizontally inside viewport
  const minVisibleX = Math.min(100, width);
  const minX = -width + minVisibleX;
  const maxX = vpW - minVisibleX;
  const x = Math.max(minX, Math.min(rect.x, maxX));
  const y = Math.max(4, Math.min(rect.y, Math.max(4, vpH - 52)));

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    isMaximized: Boolean(rect.isMaximized),
  };
}

function readStoredRect(id: string): FloatingWindowRect | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + id);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.x === "number" &&
      typeof parsed?.y === "number" &&
      typeof parsed?.width === "number" &&
      typeof parsed?.height === "number" &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y) &&
      Number.isFinite(parsed.width) &&
      Number.isFinite(parsed.height)
    ) {
      return {
        x: parsed.x,
        y: parsed.y,
        width: parsed.width,
        height: parsed.height,
        isMaximized: Boolean(parsed.isMaximized),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeStoredRect(id: string, rect: FloatingWindowRect) {
  try {
    localStorage.setItem(STORAGE_PREFIX + id, JSON.stringify(rect));
  } catch {
    // Ignore quota/storage errors
  }
}

export function useFloatingWindow({
  id,
  isOpen,
  minWidth = 340,
  minHeight = 280,
  getDefaultRect,
  baseZIndex = 50,
  mobileFullscreen = true,
}: UseFloatingWindowOptions) {
  const getDefaultRectRef = useRef(getDefaultRect);
  getDefaultRectRef.current = getDefaultRect;

  const [rect, setRect] = useState<FloatingWindowRect>(() => {
    const { w, h } = getViewport();
    const stored = readStoredRect(id);
    const initial = stored ?? getDefaultRectRef.current(w, h);
    return clampRect(initial, minWidth, minHeight, w, h);
  });

  const rectRef = useRef(rect);
  rectRef.current = rect;

  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [zIndex, setZIndex] = useState(() => getWindowZIndex(id, baseZIndex));
  const [isMobile, setIsMobile] = useState(() => getViewport().w < 640);

  // Sync stacking order whenever window opens/closes
  useEffect(() => {
    const handleOrderChange = () => {
      setZIndex(getWindowZIndex(id, baseZIndex));
    };
    orderListeners.add(handleOrderChange);

    if (isOpen) {
      registerWindow(id);
      const { w, h } = getViewport();
      setIsMobile(w < 640);
      setRect((prev) => clampRect(prev, minWidth, minHeight, w, h));
    } else {
      unregisterWindow(id);
    }

    return () => {
      orderListeners.delete(handleOrderChange);
      if (isOpen) {
        unregisterWindow(id);
      }
    };
  }, [id, isOpen, baseZIndex, minWidth, minHeight]);

  // Keep window reachable on viewport resize
  useEffect(() => {
    const onResize = () => {
      const { w, h } = getViewport();
      setIsMobile(w < 640);
      setRect((prev) => clampRect(prev, minWidth, minHeight, w, h));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [minWidth, minHeight]);

  const bringToFront = useCallback(() => {
    bringWindowToFront(id);
  }, [id]);

  const resetPosition = useCallback(() => {
    const { w, h } = getViewport();
    const next = clampRect(
      { ...getDefaultRectRef.current(w, h), isMaximized: false },
      minWidth,
      minHeight,
      w,
      h
    );
    setRect(next);
    rectRef.current = next;
    writeStoredRect(id, next);
    bringWindowToFront(id);
  }, [id, minWidth, minHeight]);

  const toggleMaximize = useCallback(() => {
    const { w, h } = getViewport();
    setRect((prev) => {
      const next: FloatingWindowRect = prev.isMaximized
        ? clampRect({ ...prev, isMaximized: false }, minWidth, minHeight, w, h)
        : { ...prev, isMaximized: true };
      rectRef.current = next;
      writeStoredRect(id, next);
      return next;
    });
    bringWindowToFront(id);
  }, [id, minWidth, minHeight]);

  const onDragStart = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;

      bringWindowToFront(id);
      if (rectRef.current.isMaximized || (mobileFullscreen && isMobile)) return;

      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const originX = rectRef.current.x;
      const originY = rectRef.current.y;

      setIsDragging(true);
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.userSelect = "none";

      const handleMove = (ev: PointerEvent) => {
        const { w, h } = getViewport();
        const next = clampRect(
          {
            ...rectRef.current,
            x: originX + (ev.clientX - startX),
            y: originY + (ev.clientY - startY),
          },
          minWidth,
          minHeight,
          w,
          h
        );
        rectRef.current = next;
        setRect(next);
      };

      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        document.body.style.userSelect = prevUserSelect;
        setIsDragging(false);
        writeStoredRect(id, rectRef.current);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [id, minWidth, minHeight, isMobile, mobileFullscreen]
  );

  const onResizeStart = useCallback(
    (direction: ResizeDirection) => (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      if (rectRef.current.isMaximized || (mobileFullscreen && isMobile)) return;

      e.preventDefault();
      e.stopPropagation();
      bringWindowToFront(id);

      const startX = e.clientX;
      const startY = e.clientY;
      const origin = { ...rectRef.current };

      setIsResizing(true);
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.userSelect = "none";

      const handleMove = (ev: PointerEvent) => {
        const { w, h } = getViewport();
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        let nextX = origin.x;
        let nextWidth = origin.width;
        let nextHeight = origin.height;

        if (direction.includes("e")) {
          nextWidth = origin.width + dx;
        }
        if (direction.includes("w")) {
          const maxLeftWidth = origin.x + origin.width - 8;
          const rawWidth = Math.max(minWidth, Math.min(origin.width - dx, maxLeftWidth));
          nextX = origin.x + (origin.width - rawWidth);
          nextWidth = rawWidth;
        }
        if (direction.includes("s")) {
          nextHeight = origin.height + dy;
        }

        const safeMaxW = Math.max(260, w - 12);
        const safeMaxH = Math.max(220, h - 12);
        nextWidth = Math.max(Math.min(minWidth, safeMaxW), Math.min(nextWidth, safeMaxW));
        nextHeight = Math.max(
          Math.min(minHeight, safeMaxH),
          Math.min(nextHeight, Math.min(safeMaxH, h - origin.y - 6))
        );

        const next: FloatingWindowRect = {
          ...rectRef.current,
          x: Math.round(Math.max(4 - nextWidth + Math.min(100, nextWidth), Math.min(nextX, w - Math.min(100, nextWidth)))),
          y: origin.y,
          width: Math.round(nextWidth),
          height: Math.round(nextHeight),
          isMaximized: false,
        };
        rectRef.current = next;
        setRect(next);
      };

      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        document.body.style.userSelect = prevUserSelect;
        setIsResizing(false);
        writeStoredRect(id, rectRef.current);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
    },
    [id, minWidth, minHeight, isMobile, mobileFullscreen]
  );

  const effectivelyMaximized = Boolean(rect.isMaximized) || (mobileFullscreen && isMobile);

  const style: CSSProperties = effectivelyMaximized
    ? {
        position: "fixed",
        left: 8,
        top: 8,
        width: "calc(100vw - 16px)",
        height: "calc(100vh - 16px)",
        zIndex,
      }
    : {
        position: "fixed",
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        zIndex,
      };

  return {
    rect,
    style,
    zIndex,
    isDragging,
    isResizing,
    isMaximized: effectivelyMaximized,
    isUserMaximized: Boolean(rect.isMaximized),
    bringToFront,
    resetPosition,
    toggleMaximize,
    onDragStart,
    onResizeStart,
  };
}
