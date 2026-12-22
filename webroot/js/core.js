export const STATE_DIR = "/data/adb/modules/netboost";

export const SYSCTL_KEY_RE = /^[a-z0-9_.-]+$/;
export const SYSCTL_VALUE_RE = /^[A-Za-z0-9 _.,+-]{1,128}$/;

export function isValidSysctlKey(key) {
  return typeof key === "string" && key.length <= 64 && SYSCTL_KEY_RE.test(key);
}

export function isValidSysctlValue(value) {
  return typeof value === "string" && SYSCTL_VALUE_RE.test(value);
}

export function isValidDnsHostname(host) {
  if (typeof host !== "string" || !host || host.length > 253) return false;
  if (!/^[A-Za-z0-9.-]+$/.test(host)) return false;
  if (host.includes("..") || host.startsWith(".") || host.endsWith(".")) return false;
  return host.split(".").every((label) =>
    label.length > 0 &&
    label.length <= 63 &&
    !label.startsWith("-") &&
    !label.endsWith("-")
  );
}

export function normalizeSpace(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

export function makeClickable(element, handler) {
  element.addEventListener("click", handler);
  element.setAttribute("role", "button");
  element.setAttribute("tabindex", "0");
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handler();
    }
  });
}

export function setPressed(element, value) {
  if (element && typeof element.setAttribute === "function") {
    element.setAttribute("aria-pressed", String(value));
  }
}

const ICONS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.5 3.8 5.7 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.7-3.8-9s1.3-6.5 3.8-9z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>',
  shieldcheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3"/><path d="M14 2v4M8 10v4M16 18v4"/>'
};

const EMOJI_ICONS = {
  "🔵": "globe",
  "📍": "search",
  "🟢": "shieldcheck",
  "🎵": "zap",
  "🔒": "lock",
  "🟠": "globe",
  "🚫": "ban",
  "⚙": "sliders"
};

export function icon(symbol) {
  const name = EMOJI_ICONS[String(symbol ?? "").replace(/\uFE0F/g, "")];
  if (!name) return String(symbol ?? "");
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}
