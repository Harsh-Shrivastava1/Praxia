import { useIsFetching, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUp, Sparkles } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";

const SPOTLIGHT_SEEN_USERS_KEY = "praxia_help_spotlight_seen_users_v1";
const SPOTLIGHT_DURATION_MS = 5000;
const DASHBOARD_SETTLE_DELAY_MS = 350;

interface TargetMetrics {
  top: number;
  left: number;
  width: number;
  height: number;
  isFallbackTrigger: boolean;
}

function readSeenUserMap(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SPOTLIGHT_SEEN_USERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (val === true) {
        result[key] = true;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function hasUserSeenSpotlight(userId: string): boolean {
  if (!userId) return true;
  return Boolean(readSeenUserMap()[userId]);
}

function markUserSpotlightSeen(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    const map = readSeenUserMap();
    map[userId] = true;
    window.localStorage.setItem(SPOTLIGHT_SEEN_USERS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota restrictions cleanly
  }
}

function findVisibleTarget(): { element: HTMLElement; isFallbackTrigger: boolean } | null {
  if (typeof document === "undefined") return null;

  const primaryCandidates = document.querySelectorAll<HTMLElement>(
    '[data-spotlight-target="help-quick-guide"]',
  );
  for (const el of primaryCandidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { element: el, isFallbackTrigger: false };
    }
  }

  const fallbackEl = document.querySelector<HTMLElement>(
    '[data-spotlight-target="mobile-nav-trigger"]',
  );
  if (fallbackEl) {
    const rect = fallbackEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { element: fallbackEl, isFallbackTrigger: true };
    }
  }

  return null;
}

export function FirstLoginHelpSpotlight() {
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const helpSpotlightPending = useAppStore((s) => s.helpSpotlightPending);
  const consumeHelpSpotlight = useAppStore((s) => s.consumeHelpSpotlight);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const mobileSidebarOpen = useAppStore((s) => s.mobileSidebarOpen);

  const [active, setActive] = useState(false);
  const [metrics, setMetrics] = useState<TargetMetrics | null>(null);
  const targetElementRef = useRef<HTMLElement | null>(null);

  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: praxiaService.user.getProfile,
    enabled: isAuthenticated,
  });

  const userFetchingCount = useIsFetching({ queryKey: ["current-user"] });

  const measureTarget = useCallback(() => {
    const found = findVisibleTarget();
    if (!found) {
      targetElementRef.current = null;
      setMetrics(null);
      return false;
    }

    targetElementRef.current = found.element;
    const rect = found.element.getBoundingClientRect();
    const pad = 4;
    setMetrics({
      top: Math.max(0, rect.top - pad),
      left: Math.max(0, rect.left - pad),
      width: rect.width + pad * 2,
      height: rect.height + pad * 2,
      isFallbackTrigger: found.isFallbackTrigger,
    });
    return true;
  }, []);

  // Reset cleanly on logout
  useEffect(() => {
    if (!isAuthenticated) {
      setActive(false);
      setMetrics(null);
      targetElementRef.current = null;
    }
  }, [isAuthenticated]);

  // Trigger strictly after explicit login, once user identity & sidebar/dashboard are rendered
  useEffect(() => {
    if (!isAuthenticated || !helpSpotlightPending || userFetchingCount > 0 || !user?.id) {
      return;
    }

    if (hasUserSeenSpotlight(user.id)) {
      consumeHelpSpotlight();
      return;
    }

    const activeUserId = user.id;
    let cancelled = false;
    let pollTimerId: number | undefined;
    let settleTimerId: number | undefined;
    let attempts = 0;
    const maxAttempts = 40;

    const waitUntilRendered = () => {
      if (cancelled) return;

      const hasMain = Boolean(document.querySelector("main"));
      const hasTarget = findVisibleTarget() !== null;

      if (hasMain && hasTarget) {
        settleTimerId = window.setTimeout(() => {
          if (cancelled) return;
          if (hasUserSeenSpotlight(activeUserId)) {
            consumeHelpSpotlight();
            return;
          }
          if (!measureTarget()) {
            consumeHelpSpotlight();
            return;
          }
          markUserSpotlightSeen(activeUserId);
          consumeHelpSpotlight();
          setActive(true);
        }, DASHBOARD_SETTLE_DELAY_MS);
        return;
      }

      attempts += 1;
      if (attempts < maxAttempts) {
        pollTimerId = window.setTimeout(waitUntilRendered, 100);
      } else {
        consumeHelpSpotlight();
      }
    };

    waitUntilRendered();

    return () => {
      cancelled = true;
      if (pollTimerId !== undefined) window.clearTimeout(pollTimerId);
      if (settleTimerId !== undefined) window.clearTimeout(settleTimerId);
    };
  }, [consumeHelpSpotlight, helpSpotlightPending, isAuthenticated, measureTarget, user?.id, userFetchingCount]);

  // Keep spotlight aligned during viewport/sidebar transitions while active
  useLayoutEffect(() => {
    if (!active) return;

    measureTarget();

    let rafId: number | undefined;
    const startTime = performance.now();
    const trackTransition = () => {
      measureTarget();
      if (performance.now() - startTime < 260) {
        rafId = window.requestAnimationFrame(trackTransition);
      }
    };
    rafId = window.requestAnimationFrame(trackTransition);

    const handleReposition = () => {
      measureTarget();
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            measureTarget();
          })
        : null;

    if (resizeObserver && targetElementRef.current) {
      resizeObserver.observe(targetElementRef.current);
      resizeObserver.observe(document.body);
    }

    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      if (rafId !== undefined) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [active, measureTarget, mobileSidebarOpen, sidebarCollapsed]);

  // Auto-dismiss strictly after 5 seconds without blocking interaction
  useEffect(() => {
    if (!active) return;

    const timerId = window.setTimeout(() => {
      setActive(false);
    }, SPOTLIGHT_DURATION_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [active]);

  if (!active || !metrics || typeof document === "undefined") {
    return null;
  }

  const viewportWidth = window.innerWidth;
  const placeBelow = metrics.isFallbackTrigger;
  const placeAboveRightEdge = !placeBelow && metrics.left + metrics.width + 210 > viewportWidth;

  const calloutStyle: React.CSSProperties = placeBelow
    ? {
        top: metrics.top + metrics.height + 10,
        left: Math.min(Math.max(12, metrics.left), Math.max(12, viewportWidth - 190)),
      }
    : placeAboveRightEdge
      ? {
          top: Math.max(12, metrics.top - 46),
          left: Math.min(Math.max(12, metrics.left), Math.max(12, viewportWidth - 190)),
        }
      : {
          top: metrics.top + metrics.height / 2,
          left: metrics.left + metrics.width + 12,
          transform: "translateY(-50%)",
        };

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden animate-in fade-in duration-200"
    >
      {/* Cutout overlay dims the rest of the workspace while keeping Help & quick guide bright */}
      <div
        className="fixed rounded-lg transition-[top,left,width,height] duration-150 ease-out"
        style={{
          top: metrics.top,
          left: metrics.left,
          width: metrics.width,
          height: metrics.height,
          boxShadow: "0 0 0 9999px rgba(9, 9, 11, 0.34)",
        }}
      />

      {/* Subtle blue highlight frame around Help & quick guide */}
      <div
        className="fixed rounded-lg border-2 border-blue-500/90 bg-blue-500/8 shadow-[0_0_0_4px_rgba(59,130,246,0.16),0_0_18px_rgba(37,99,235,0.28)] transition-[top,left,width,height] duration-150 ease-out"
        style={{
          top: metrics.top,
          left: metrics.left,
          width: metrics.width,
          height: metrics.height,
        }}
      />

      {/* Animated pointing arrow + "Start from here" label */}
      <div
        className="fixed flex items-center gap-2 transition-[top,left] duration-150 ease-out"
        style={calloutStyle}
      >
        {placeBelow ? (
          <div className="flex flex-col items-start gap-1">
            <ArrowUp
              className="ml-3 size-4 text-blue-600 drop-shadow-xs"
              style={{ animation: "spotlight-arrow-y 1.15s ease-in-out infinite" }}
            />
            <div className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-foreground shadow-lg">
              <Sparkles className="size-3.5 text-blue-600" />
              <span>Start from here</span>
            </div>
          </div>
        ) : (
          <>
            <ArrowLeft
              className="size-4 shrink-0 text-blue-500 drop-shadow-sm"
              style={{ animation: "spotlight-arrow-x 1.15s ease-in-out infinite" }}
            />
            <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-foreground shadow-lg">
              <Sparkles className="size-3.5 text-blue-600" />
              <span>Start from here</span>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
