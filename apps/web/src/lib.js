// Shared client infrastructure: History router with POP scroll restoration, stale-while-revalidate query cache,
// in-flight GET deduplication, global busy progress store, and offline network awareness.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/* ---------- Router with History-Key Scroll Restoration ---------- */

const routeListeners = new Set();
const notifyRoute = () => routeListeners.forEach((l) => l());

const scrollPositions = new Map();
let currentHistoryKey = history.state?.bKey ?? "initial";
if (!history.state?.bKey) {
  try {
    history.replaceState({ ...history.state, bKey: currentHistoryKey }, "");
  } catch {
    /* ignore restricted history environments */
  }
}

addEventListener("popstate", (e) => {
  const nextKey = e.state?.bKey ?? `${location.pathname}${location.search}`;
  currentHistoryKey = nextKey;
  notifyRoute();
  const savedY = scrollPositions.get(nextKey);
  requestAnimationFrame(() => {
    window.scrollTo(0, typeof savedY === "number" ? savedY : 0);
  });
});

export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  scrollPositions.set(currentHistoryKey, window.scrollY);
  const nextKey = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  currentHistoryKey = nextKey;
  history[replace ? "replaceState" : "pushState"]({ bKey: nextKey }, "", to);
  if (!to.includes("#")) window.scrollTo(0, 0);
  notifyRoute();
}

export function useLocation() {
  return useSyncExternalStore(
    (l) => (routeListeners.add(l), () => routeListeners.delete(l)),
    () => location.pathname + location.search,
  );
}

/** Matches "/o/:org/monitors/:id" against a path; returns named params or null. */
export function match(pattern, path) {
  const a = pattern.split("/").filter(Boolean);
  const b = path.split("?")[0].split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

// Intercept internal links for instant SPA transitions
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute("download")) return;
  const href = a.getAttribute("href");
  if (!href || !href.startsWith("/") || href.startsWith("//") || href.startsWith("/v1/") || href.startsWith("/status/") || href.startsWith("/hb/")) return;
  if (href.includes("#") && (href.startsWith("#") || href.split("#")[0] === location.pathname)) return;
  e.preventDefault();
  navigate(href);
});

/* ---------- Global Busy Telemetry & Offline Status ---------- */

let activeRequests = 0;
const busyListeners = new Set();
function bumpBusy(delta) {
  activeRequests = Math.max(0, activeRequests + delta);
  busyListeners.forEach((l) => l());
}
export function useBusy() {
  return useSyncExternalStore(
    (l) => (busyListeners.add(l), () => busyListeners.delete(l)),
    () => activeRequests > 0,
  );
}

const onlineListeners = new Set();
addEventListener("online", () => onlineListeners.forEach((l) => l()));
addEventListener("offline", () => onlineListeners.forEach((l) => l()));
export function useOnline() {
  return useSyncExternalStore(
    (l) => (onlineListeners.add(l), () => onlineListeners.delete(l)),
    () => navigator.onLine !== false,
  );
}

/* ---------- Stale-While-Revalidate Cache & Deduplicated API Client ---------- */

const lastAnswer = new Map();
const inFlight = new Map();
const cacheListeners = new Set();

export function invalidateCache(prefix = "") {
  if (!prefix) {
    // Keep lastAnswer for instant stale paint while triggering background revalidation
    cacheListeners.forEach((l) => l());
    return;
  }
  for (const key of lastAnswer.keys()) {
    if (key.startsWith(prefix)) lastAnswer.delete(key);
  }
  cacheListeners.forEach((l) => l());
}

export function clearApiCache() {
  lastAnswer.clear();
  inFlight.clear();
}

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.detail ?? body?.title ?? `The server answered ${status}`);
    this.status = status;
    this.code = body?.code;
    this.errors = body?.errors ?? [];
  }
  about(field) {
    return this.errors.find((x) => x.path === field)?.message;
  }
}

async function rawCall(method, path, body) {
  bumpBusy(1);
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: path.startsWith("/status/") ? "no-cache" : "default",
      headers: {
        accept: "application/json",
        "x-beacon": "1",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (res.status === 401 && location.pathname.startsWith("/o/") && path !== "/v1/me") {
      clearApiCache();
      location.assign(`/signin?next=${encodeURIComponent(location.pathname)}`);
    }
    if (!res.ok) throw new ApiError(res.status, data);
    if (method === "GET") {
      lastAnswer.set(path, data);
    } else if (!path.startsWith("/v1/client-errors") && !path.endsWith("/test") && !path.endsWith("/alert-preview")) {
      cacheListeners.forEach((l) => l());
    }
    return data;
  } finally {
    bumpBusy(-1);
  }
}

function getDeduplicated(path) {
  const existing = inFlight.get(path);
  if (existing) return existing;
  const req = rawCall("GET", path).finally(() => {
    if (inFlight.get(path) === req) inFlight.delete(path);
  });
  inFlight.set(path, req);
  return req;
}

export const api = {
  get: (p) => getDeduplicated(p),
  post: (p, b = {}) => rawCall("POST", p, b),
  patch: (p, b) => rawCall("PATCH", p, b),
  put: (p, b) => rawCall("PUT", p, b),
  del: (p) => rawCall("DELETE", p),
};

/**
 * Stale-while-revalidate query hook:
 * - Resolves in 0ms from `lastAnswer` when revisiting any screen (zero blank spinner flash).
 * - Deduplicates concurrent GET requests to the same endpoint.
 * - Automatically revalidates on interval, tab focus, reconnection, or after any mutation.
 */
export function useLoad(path, { every } = {}) {
  const cached = path ? lastAnswer.get(path) : null;
  const [state, setState] = useState(() => ({
    data: cached ?? null,
    error: null,
    loading: !!path && cached === undefined,
    refreshing: false,
  }));
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) {
      setState({ data: null, error: null, loading: false, refreshing: false });
      return;
    }
    let live = true;
    const warm = lastAnswer.get(path);
    if (warm !== undefined) {
      setState((s) => (s.data === warm && !s.loading ? s : { data: warm, error: null, loading: false, refreshing: true }));
    } else {
      setState({ data: null, error: null, loading: true, refreshing: false });
    }

    const run = () => {
      if (document.hidden && every) return;
      setState((s) => (s.data ? { ...s, refreshing: true } : s));
      getDeduplicated(path).then(
        (data) => live && setState({ data, error: null, loading: false, refreshing: false }),
        (error) => live && setState((s) => ({ ...s, error, loading: false, refreshing: false })),
      );
    };

    run();
    const timer = every ? setInterval(run, every) : null;
    const onVisible = () => !document.hidden && run();
    const onMutate = () => !document.hidden && run();
    document.addEventListener("visibilitychange", onVisible);
    addEventListener("online", run);
    cacheListeners.add(onMutate);

    return () => {
      live = false;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      removeEventListener("online", run);
      cacheListeners.delete(onMutate);
    };
  }, [path, every, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}

/** Button mutation helper: tracks busy state and surfaces structured API errors. */
export function useAction(fn) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (...args) => {
    setBusy(true);
    setError(null);
    try {
      return await fn(...args);
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, error, setError };
}

export function download(name, text, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const csv = (rows) => rows.map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
