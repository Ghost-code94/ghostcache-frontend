import { onCLS, onFCP, onINP, onLCP, onTTFB } from "web-vitals";

const OTLP_HTTP_ENDPOINT = String(import.meta.env.REACT_APP_OTLP_HTTP_ENDPOINT || "").trim();
const FRONTEND_TELEMETRY_ENDPOINT = String(import.meta.env.REACT_APP_FRONTEND_TELEMETRY_ENDPOINT || "").trim().replace(/\/+$/, "");
const SERVICE_NAME = String(import.meta.env.REACT_APP_SERVICE_NAME || "ghostcache-frontend").trim();
const SERVICE_ENVIRONMENT = String(import.meta.env.REACT_APP_SERVICE_ENVIRONMENT || "local").trim();
const OTEL_ENABLED = String(import.meta.env.REACT_APP_OTEL_ENABLED || "false").toLowerCase() === "true";
const METRICS_ENABLED = String(import.meta.env.REACT_APP_FRONTEND_METRICS_ENABLED || "false").toLowerCase() === "true";
const LOGS_ENABLED = String(import.meta.env.REACT_APP_FRONTEND_LOGS_ENABLED || "false").toLowerCase() === "true";

const TRACE_FLAGS_SAMPLED = "01";
const CLIENT_SPAN_KIND = 3;
const STATUS_CODE_OK = 1;
const STATUS_CODE_ERROR = 2;

function randomHex(bytes) {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => value.toString(16).padStart(2, "0")).join("");
}

function randomTraceId() {
  let value = randomHex(16);
  while (/^0+$/.test(value)) value = randomHex(16);
  return value;
}

function randomSpanId() {
  let value = randomHex(8);
  while (/^0+$/.test(value)) value = randomHex(8);
  return value;
}

function unixNanoNow() {
  return String(BigInt(Date.now()) * 1000000n);
}

function attr(key, value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value)
      ? { key, value: { intValue: value } }
      : { key, value: { doubleValue: value } };
  }
  if (typeof value === "boolean") return { key, value: { boolValue: value } };
  return { key, value: { stringValue: String(value) } };
}

function normalizeUrl(input) {
  try {
    if (input instanceof Request) return input.url;
    if (input instanceof URL) return input.href;
    return String(input || "");
  } catch {
    return "";
  }
}

function safeUrl(rawUrl) {
  try {
    return new URL(rawUrl, window.location.href);
  } catch {
    return null;
  }
}

function pathFromUrl(rawUrl) {
  const parsed = safeUrl(rawUrl);
  return parsed?.pathname || window.location.pathname || "/";
}

function isEndpointUrl(rawUrl, endpoint) {
  if (!rawUrl || !endpoint) return false;
  try {
    const url = new URL(rawUrl, window.location.href);
    const endpointUrl = new URL(endpoint, window.location.href);
    return url.origin === endpointUrl.origin && url.pathname.startsWith(endpointUrl.pathname);
  } catch {
    return rawUrl.startsWith(endpoint);
  }
}

function isTelemetryUrl(rawUrl) {
  return isEndpointUrl(rawUrl, OTLP_HTTP_ENDPOINT) || isEndpointUrl(rawUrl, FRONTEND_TELEMETRY_ENDPOINT);
}

function shouldTraceUrl(rawUrl) {
  if (!rawUrl || !OTLP_HTTP_ENDPOINT || isTelemetryUrl(rawUrl)) return false;

  try {
    const url = new URL(rawUrl, window.location.href);
    const localHosts = new Set(["localhost", "127.0.0.1", window.location.hostname]);
    return localHosts.has(url.hostname);
  } catch {
    return true;
  }
}

function shouldReportFrontendTelemetry() {
  return Boolean(FRONTEND_TELEMETRY_ENDPOINT && (METRICS_ENABLED || LOGS_ENABLED));
}

function buildPayload(span) {
  const attributes = [
    attr("service.name", SERVICE_NAME),
    attr("service.environment", SERVICE_ENVIRONMENT),
    attr("telemetry.sdk.name", "ghostcache-browser-local"),
    attr("telemetry.sdk.language", "webjs"),
  ].filter(Boolean);

  return {
    resourceSpans: [
      {
        resource: { attributes },
        scopeSpans: [
          {
            scope: { name: "ghostcache.frontend.local", version: "1.0.0" },
            spans: [span],
          },
        ],
      },
    ],
  };
}

function rawFetch() {
  const fetchImpl = window.__ghostcacheOriginalFetch || window.fetch;
  return typeof fetchImpl === "function" ? fetchImpl.bind(window) : null;
}

function postJson(path, payload, enabled) {
  if (!enabled || !FRONTEND_TELEMETRY_ENDPOINT) return;
  const fetchImpl = rawFetch();
  if (!fetchImpl) return;

  fetchImpl(`${FRONTEND_TELEMETRY_ENDPOINT}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {});
}

function exportSpan(span, fetchImpl) {
  if (!OTEL_ENABLED || !OTLP_HTTP_ENDPOINT) return;

  fetchImpl(OTLP_HTTP_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPayload(span)),
    keepalive: true,
  }).catch(() => {});
}

function baseLogFields() {
  return {
    service_name: SERVICE_NAME,
    service_environment: SERVICE_ENVIRONMENT,
    user_agent: navigator.userAgent,
    path: window.location.pathname || "/",
  };
}

function sanitizeMessage(value, maxLength = 1000) {
  if (value === undefined || value === null) return "";
  const text = value instanceof Error ? value.message : String(value);
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
}

function serializeError(error) {
  if (!error) return {};
  const candidate = error instanceof Error ? error : error?.reason instanceof Error ? error.reason : null;
  if (candidate) {
    return {
      error_type: candidate.name || "Error",
      error_message: sanitizeMessage(candidate.message),
      stack: sanitizeMessage(candidate.stack, 2000),
    };
  }
  return {
    error_type: error?.type || "Error",
    error_message: sanitizeMessage(error?.message || error?.reason || error),
  };
}

function logEvent(level, message, fields = {}) {
  postJson("/v1/logs", {
    ...baseLogFields(),
    ...fields,
    level,
    message: sanitizeMessage(message),
    "@timestamp": new Date().toISOString(),
  }, LOGS_ENABLED);
}

function metricEvent(type, fields = {}) {
  postJson("/v1/metrics", {
    ...fields,
    type,
    path: fields.path || window.location.pathname || "/",
    timestamp: Date.now(),
  }, METRICS_ENABLED);
}

function makeHttpSpan({ traceId, spanId, method, url, startTime, endTime, status, error }) {
  const parsed = safeUrl(url);

  const attributes = [
    attr("http.request.method", method),
    attr("url.full", parsed?.href || url),
    attr("url.path", parsed?.pathname),
    attr("server.address", parsed?.hostname),
    attr("server.port", parsed?.port ? Number(parsed.port) : undefined),
    attr("http.response.status_code", status),
    attr("error.type", error?.name),
    attr("error.message", error?.message),
  ].filter(Boolean);

  return {
    traceId,
    spanId,
    name: `${method} ${parsed?.pathname || url}`,
    kind: CLIENT_SPAN_KIND,
    startTimeUnixNano: startTime,
    endTimeUnixNano: endTime,
    attributes,
    status: error || (status && status >= 500)
      ? { code: STATUS_CODE_ERROR, message: error?.message || `HTTP ${status}` }
      : { code: STATUS_CODE_OK },
  };
}

function recordHttpTelemetry({ method, url, status, durationMs, error, traceId, spanId }) {
  if (!shouldReportFrontendTelemetry() || isTelemetryUrl(url)) return;

  const path = pathFromUrl(url);
  const outcome = error || status >= 500 || status === 0 ? "error" : "success";

  metricEvent("http_request", {
    method,
    path,
    status: status || 0,
    duration_ms: durationMs,
    outcome,
  });

  logEvent(outcome === "error" ? "error" : "info", "frontend_http_request_completed", {
    event_action: "frontend_http_request_completed",
    method,
    path,
    status: status || 0,
    duration_ms: durationMs,
    trace_id: traceId,
    span_id: spanId,
    ...serializeError(error),
  });
}

function installFetchTracing() {
  if ((!OTEL_ENABLED && !shouldReportFrontendTelemetry()) || window.__ghostcacheFetchTracingInstalled) return;
  if (typeof window.fetch !== "function") return;

  const originalFetch = window.fetch.bind(window);
  window.__ghostcacheOriginalFetch = originalFetch;
  window.__ghostcacheFetchTracingInstalled = true;

  window.fetch = async (input, init = {}) => {
    const url = normalizeUrl(input);
    if (isTelemetryUrl(url)) return originalFetch(input, init);

    const method = String(init.method || (input instanceof Request ? input.method : "GET") || "GET").toUpperCase();
    const traceId = randomTraceId();
    const spanId = randomSpanId();
    const traceparent = `00-${traceId}-${spanId}-${TRACE_FLAGS_SAMPLED}`;
    const spanStartTime = unixNanoNow();
    const metricStartTime = performance.now();
    const shouldTrace = shouldTraceUrl(url);

    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    if (shouldTrace) headers.set("traceparent", traceparent);

    try {
      const response = await originalFetch(input, { ...init, headers });
      const durationMs = performance.now() - metricStartTime;

      if (shouldTrace) {
        exportSpan(
          makeHttpSpan({
            traceId,
            spanId,
            method,
            url,
            startTime: spanStartTime,
            endTime: unixNanoNow(),
            status: response.status,
          }),
          originalFetch,
        );
      }

      recordHttpTelemetry({ method, url, status: response.status, durationMs, traceId, spanId });
      return response;
    } catch (error) {
      const durationMs = performance.now() - metricStartTime;

      if (shouldTrace) {
        exportSpan(
          makeHttpSpan({
            traceId,
            spanId,
            method,
            url,
            startTime: spanStartTime,
            endTime: unixNanoNow(),
            error,
          }),
          originalFetch,
        );
      }

      recordHttpTelemetry({ method, url, status: 0, durationMs, error, traceId, spanId });
      throw error;
    }
  };
}

function recordPageLoadTrace() {
  if (!OTEL_ENABLED || !OTLP_HTTP_ENDPOINT || window.__ghostcachePageLoadTraced) return;
  window.__ghostcachePageLoadTraced = true;

  const traceId = randomTraceId();
  const spanId = randomSpanId();
  const startTime = String(BigInt(Math.floor(performance.timeOrigin || Date.now())) * 1000000n);
  const endTime = unixNanoNow();

  exportSpan(
    {
      traceId,
      spanId,
      name: "page.load",
      kind: CLIENT_SPAN_KIND,
      startTimeUnixNano: startTime,
      endTimeUnixNano: endTime,
      attributes: [
        attr("url.full", window.location.href),
        attr("url.path", window.location.pathname),
        attr("user_agent.original", navigator.userAgent),
      ].filter(Boolean),
      status: { code: STATUS_CODE_OK },
    },
    rawFetch() || window.fetch.bind(window),
  );
}

function recordPageView(reason = "load") {
  if (!shouldReportFrontendTelemetry()) return;
  const path = window.location.pathname || "/";
  metricEvent("page_view", { path, reason });
  logEvent("info", "frontend_page_view", {
    event_action: "frontend_page_view",
    path,
    reason,
  });
}

function installRouteTracking() {
  if (!shouldReportFrontendTelemetry() || window.__ghostcacheRouteTrackingInstalled) return;
  window.__ghostcacheRouteTrackingInstalled = true;

  let lastPath = window.location.pathname || "/";
  const recordIfChanged = (reason) => {
    window.setTimeout(() => {
      const nextPath = window.location.pathname || "/";
      if (nextPath !== lastPath) {
        lastPath = nextPath;
        recordPageView(reason);
      }
    }, 0);
  };

  ["pushState", "replaceState"].forEach((name) => {
    const original = window.history[name];
    window.history[name] = function patchedHistoryMethod(...args) {
      const result = original.apply(this, args);
      recordIfChanged(name);
      return result;
    };
  });

  window.addEventListener("popstate", () => recordIfChanged("popstate"));
}

function installWebVitals() {
  if (!shouldReportFrontendTelemetry() || window.__ghostcacheWebVitalsInstalled) return;
  window.__ghostcacheWebVitalsInstalled = true;

  const recordVital = (metric) => {
    const path = window.location.pathname || "/";
    const webVital = {
      name: metric.name,
      value: metric.value,
      rating: metric.rating,
      id: metric.id,
      navigation_type: metric.navigationType,
    };

    metricEvent("web_vital", {
      path,
      name: metric.name,
      value: metric.value,
      rating: metric.rating,
    });

    logEvent(metric.rating === "poor" ? "warn" : "info", "frontend_web_vital", {
      event_action: "frontend_web_vital",
      path,
      web_vital: webVital,
      message: `frontend_web_vital ${metric.name}=${metric.value}`,
    });
  };

  onCLS(recordVital);
  onFCP(recordVital);
  onINP(recordVital);
  onLCP(recordVital);
  onTTFB(recordVital);
}

function installErrorHandlers() {
  if (!shouldReportFrontendTelemetry() || window.__ghostcacheErrorHandlersInstalled) return;
  window.__ghostcacheErrorHandlersInstalled = true;

  window.addEventListener("error", (event) => {
    const errorFields = serializeError(event.error || event.message || event);
    const path = window.location.pathname || "/";
    metricEvent("browser_error", { path, ...errorFields });
    logEvent("error", "frontend_browser_error", {
      event_action: "frontend_browser_error",
      path,
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
      ...errorFields,
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const errorFields = serializeError(event.reason || event);
    const path = window.location.pathname || "/";
    metricEvent("browser_error", { path, ...errorFields });
    logEvent("error", "frontend_unhandled_rejection", {
      event_action: "frontend_unhandled_rejection",
      path,
      ...errorFields,
    });
  });
}

function installConsoleCapture() {
  if (!shouldReportFrontendTelemetry() || window.__ghostcacheConsoleCaptureInstalled) return;
  window.__ghostcacheConsoleCaptureInstalled = true;

  ["warn", "error"].forEach((level) => {
    const original = console[level]?.bind(console);
    if (!original) return;

    console[level] = (...args) => {
      original(...args);
      const message = args.map((arg) => sanitizeMessage(arg instanceof Error ? arg.message : arg, 300)).join(" ");
      const errorFields = args.find((arg) => arg instanceof Error) ? serializeError(args.find((arg) => arg instanceof Error)) : {};
      const path = window.location.pathname || "/";
      metricEvent("console", { level, path });
      logEvent(level, message || `console.${level}`, {
        event_action: "frontend_console_event",
        path,
        ...errorFields,
      });
    };
  });
}

export function initializeObservability() {
  installFetchTracing();
  recordPageLoadTrace();
  recordPageView("load");
  installRouteTracking();
  installWebVitals();
  installErrorHandlers();
  installConsoleCapture();
}

export function initializeTracing() {
  initializeObservability();
}
