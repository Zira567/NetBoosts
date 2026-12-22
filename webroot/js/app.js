import Bridge from "./bridge.js";
import I18n from "./i18n.js";
import {
  STATE_DIR,
  isValidSysctlKey,
  isValidSysctlValue,
  normalizeSpace,
  escapeHtml,
  makeClickable,
  setPressed
} from "./core.js";
import { loadDnsProfiles } from "./dns.js";
import { refreshStatus } from "./status.js";
import {
  initNetworkTest,
  setNetworkTestState,
  getNetworkTestState
} from "./network.js";
import {
  parseTcpResolution,
  renderTcpResolution,
  loadTcpResolution
} from "./tcp-resolution.js";
const { t, pick } = I18n;
let detectedAlgos = [];
let tcpPresets = [];
let previewPreset = null;
let previewCard = null;
let previewRequest = 0;
const ICONS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.5 3.8 5.7 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.7-3.8-9s1.3-6.5 3.8-9z"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  scale: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  gamepad: '<path d="M6 12h4"/><path d="M8 10v4"/><path d="M15 11h.01M18 13h.01"/><rect x="2" y="6" width="20" height="12" rx="4"/>',
  signal: '<path d="M2 20h2M7 20v-4M12 20v-8M17 20v-12M22 20V4"/>',
  sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3"/><path d="M14 2v4M8 10v4M16 18v4"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>',
  shieldcheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>'
};
const EMOJI_ICONS = {
  "🔵": "cloud", "📍": "search", "🟢": "shieldcheck", "🎵": "zap", "🔒": "lock", "🟠": "globe",
  "🚫": "ban", "⚖": "scale", "🚀": "rocket", "🛡": "shield",
  "🎮": "gamepad", "📶": "signal", "⚙": "sliders"
};
function svgIcon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}
function icon(s) {
  const name = EMOJI_ICONS[String(s ?? "").replace(/\uFE0F/g, "")];
  return name ? svgIcon(name) : (s ?? "");
}
async function loadAdvancedState() {
  try {
    const r = await Bridge.exec(`cat ${STATE_DIR}/tcp_advanced.state 2>/dev/null || true`);
    const parsed = {};
    String(r.stdout).split("\n").forEach((line) => {
      const eq = line.indexOf("=");
      if (eq <= 0) return;
      const key = line.slice(0, eq);
      const value = line.slice(eq + 1);
      if (isValidSysctlKey(key) && isValidSysctlValue(value)) parsed[key] = value;
    });
    advancedState = parsed;
  } catch (e) {  }
}

async function writeSysctl(key, value) {
  await Bridge.exec(`sh ${STATE_DIR}/backup.sh ensure ${key} && sysctl -w ${key}="${value}"`);
}
class PersistError extends Error {
  constructor(message) {
    super(message);
    this.name = "PersistError";
  }
}

let persistChain = Promise.resolve();

function enqueuePersist(entries) {
  const snapshot = entries.map(([k, v]) => [k, v]);
  const write = persistChain.then(() => atomicWriteState(snapshot));
  persistChain = write.catch(() => {});
  return write;
}

async function atomicWriteState(entries) {
  const lines = entries.map(([k, v]) => `"${k}=${v}"`).join(" ");
  const cmd =
    `mkdir -p ${STATE_DIR} && ` +
    `printf '%s\\n' ${lines} > ${STATE_DIR}/.tcp_advanced.tmp && ` +
    `mv -f ${STATE_DIR}/.tcp_advanced.tmp ${STATE_DIR}/tcp_advanced.state`;
  try {
    await Bridge.exec(cmd);
  } catch (e) {
    throw new PersistError(`no se pudo persistir ${STATE_DIR}/tcp_advanced.state`);
  }
}
async function writeTcpState(lines) {
  const quoted = lines.map((l) => `"${l}"`).join(" ");
  const cmd =
    `mkdir -p ${STATE_DIR} && ` +
    `printf '%s\\n' ${quoted} > ${STATE_DIR}/.tcp_state.tmp && ` +
    `mv -f ${STATE_DIR}/.tcp_state.tmp ${STATE_DIR}/tcp.state`;
  await Bridge.exec(cmd);
}
async function writeTcpResolution(lines) {
  const quoted = lines.map((l) => `"${l}"`).join(" ");
  const cmd =
    `mkdir -p ${STATE_DIR} && ` +
    `printf '%s\\n' ${quoted} > ${STATE_DIR}/.tcp_resolution.tmp && ` +
    `mv -f ${STATE_DIR}/.tcp_resolution.tmp ${STATE_DIR}/tcp.resolution`;
  await Bridge.exec(cmd);
}

function persistAdvancedState() {
  const entries = Object.entries(advancedState)
    .filter(([k, v]) => isValidSysctlKey(k) && isValidSysctlValue(v));
  return enqueuePersist(entries);
}
function showTab(name) {
  document.querySelectorAll(".nav-item").forEach((el) => {
    const active = el.dataset.tab === name;
    el.classList.toggle("active", active);
    if (active) el.setAttribute("aria-current", "page");
    else if (typeof el.removeAttribute === "function") el.removeAttribute("aria-current");
  });
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === name));
  if (name === "status") refreshStatus();
  if (name === "dashboard") refreshDashboard();
}
document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => showTab(item.dataset.tab));
});
const themeToggle = document.getElementById("themeToggle");
function applyTheme(mode) {
  document.documentElement.setAttribute("data-theme", mode);
  themeToggle.innerHTML = svgIcon(mode === "light" ? "sun" : "moon");
}
const savedTheme = localStorage.getItem("netboost_theme") ||
  (window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark");
applyTheme(savedTheme);
themeToggle.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
  applyTheme(next);
  localStorage.setItem("netboost_theme", next);
});
const langToggle = document.getElementById("langToggle");
const langLabel = document.getElementById("langLabel");

function applyStaticTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  });
  langLabel.textContent = I18n.getLang().toUpperCase();
}

async function rerenderDynamicContent() {
  hideTcpPreview();
  await loadDnsProfiles();
  await loadTcpPresets();
  await loadTcpCategories();
  const status = document.getElementById("status");
  const dashboard = document.getElementById("dashboard");
  if (status?.classList.contains("active")) {
    refreshStatus();
  } else if (dashboard?.classList.contains("active")) {
    refreshDashboard();
  } else {
    document.getElementById("statusList").innerHTML = `<p class="hint">${t("statusLoading")}</p>`;
  }
}

langToggle.addEventListener("click", async () => {
  const next = I18n.getLang() === "es" ? "en" : "es";
  I18n.setLang(next);
  applyStaticTranslations();
  await rerenderDynamicContent();
  setNetworkTestState(getNetworkTestState());
});

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  Bridge.toast(msg);
  setTimeout(() => el.classList.remove("show"), 2200);
}
async function loadTcpPresets() {
  const list = document.getElementById("tcpList");
  list.innerHTML = '<div class="skeleton"></div>'.repeat(3);
  const res = await fetch("config/tcp-presets.json");
  const presets = await res.json();
  tcpPresets = presets;
  await probeSysctlSupport();
  list.innerHTML = "";
  presets.forEach((p) => {
    const card = document.createElement("div");
    card.className = "card ripple";
    card.dataset.preset = p.id;
    const ccAlgo = p.congestion_control?.preferred || "";
    card.innerHTML = `<div class="emoji">${icon(p.icon)}</div><div class="label">${pick(p.name)}</div>${ccAlgo ? `<div class="sub">${escapeHtml(ccAlgo)}</div>` : ""}`;
    makeClickable(card, () => showTcpPreview(p, card));
    list.appendChild(card);
  });
  await restoreTcpSelection();
}

function hideTcpPreview() {
  previewRequest++;
  previewPreset = null;
  previewCard = null;
  document.getElementById("tcpPreview").hidden = true;
}

function appendTcpPreviewRow(key, value, note) {
  const row = document.createElement("div");
  row.className = "tcp-preview-row";
  const keyElement = document.createElement("span");
  keyElement.className = "tcp-preview-key";
  keyElement.textContent = key;
  const meta = document.createElement("span");
  meta.className = "tcp-preview-meta";
  const valueElement = document.createElement("span");
  valueElement.className = "tcp-preview-value";
  valueElement.textContent = value;
  meta.appendChild(valueElement);
  if (note) {
    const noteElement = document.createElement("span");
    noteElement.className = "tcp-preview-note";
    noteElement.textContent = note;
    meta.appendChild(noteElement);
  }
  row.append(keyElement, meta);
  document.getElementById("tcpPreviewBody").appendChild(row);
}

async function showTcpPreview(preset, card) {
  if (tcpOpInFlight) return;
  const request = ++previewRequest;
  previewPreset = preset;
  previewCard = card;
  const section = document.getElementById("tcpPreview");
  const body = document.getElementById("tcpPreviewBody");
  const applyButton = document.getElementById("tcpPreviewApply");
  section.hidden = false;
  body.textContent = t("detecting");
  applyButton.disabled = true;

  try {
    const cap = await probeCapabilities();
    const available = await getAvailableCongestionAlgos();
    if (request !== previewRequest) return;
    const targetMap = { ...(preset.base_sysctl || {}), ...(preset.sysctl || {}) };
    const avoided = new Set(preset.avoid || []);
    const rows = [];

    for (const key of avoided) {
      if (Object.prototype.hasOwnProperty.call(targetMap, key)) {
        rows.push({ key, value: targetMap[key], note: t("tcpPreviewAvoided") });
        delete targetMap[key];
      }
    }

    const cc = preset.congestion_control;
    let ccValue = null;
    let ccNote = "";
    if (cc?.preferred && cap.ccEffective.includes(cc.preferred)) {
      ccValue = cc.preferred;
    } else if (cc?.preferred && available.includes(cc.preferred)) {
      ccValue = cc.preferred;
      ccNote = t("tcpPreviewNeedsEnable");
    } else if (cc?.fallback && available.includes(cc.fallback)) {
      ccValue = cc.fallback;
      ccNote = t("tcpPreviewFallback", { from: cc.preferred });
    }
    if (ccValue) {
      targetMap["net.ipv4.tcp_congestion_control"] = ccValue;
    } else if (cc?.preferred) {
      rows.push({
        key: "net.ipv4.tcp_congestion_control",
        value: cc.preferred,
        note: t("tcpPreviewCcUnavailable")
      });
    }

    for (const [key, configuredValue] of Object.entries(targetMap)) {
      const value = key === "net.ipv4.tcp_congestion_control" ||
        advancedState[key] === undefined || advancedState[key] === ""
        ? String(configuredValue)
        : advancedState[key];
      const supported = await sysctlKeyExists(key);
      let note = supported ? t("tcpPreviewSupported") : t("tcpPreviewUnsupported");
      if (key === "net.ipv4.tcp_congestion_control" && ccNote) note = ccNote;
      rows.push({ key, value, note });
    }

    if (request !== previewRequest) return;
    body.replaceChildren();
    rows.forEach(({ key, value, note }) => appendTcpPreviewRow(key, value, note));
    applyButton.disabled = false;
  } catch (error) {
    if (request !== previewRequest) return;
    body.textContent = t("toastTcpError");
    applyButton.disabled = true;
  }
}
async function restoreTcpSelection() {
  try {
    const r = await Bridge.exec(`cat ${STATE_DIR}/tcp.state 2>/dev/null || true`);
    const saved = extractPresetId(r.stdout);
    if (!saved) return;
    const target = document.querySelector(`#tcpList .card[data-preset="${saved}"]`);
    if (target) {
      markTcpSelected(target);
    } else {
      document.querySelectorAll("#tcpList .card").forEach((c) => {
        c.classList.remove("selected");
        setPressed(c, false);
      });
    }
  } catch (e) {  }
}
function extractPresetId(content) {
  const text = String(content);
  const line = text.split("\n").find((l) => l.startsWith("preset="));
  if (line) return line.slice("preset=".length).trim();
  return text.trim().split("\n")[0]?.trim() || "";
}

function markTcpSelected(cardEl) {
  document.querySelectorAll("#tcpList .card").forEach((c) => {
    c.classList.remove("selected");
    setPressed(c, false);
  });
  cardEl?.classList.add("selected");
  setPressed(cardEl, true);
}
async function probeCapabilities() {
  const readList = async (path) => {
    try {
      const r = await Bridge.exec(`cat ${path} 2>/dev/null || true`);
      return r.stdout.trim().split(/\s+/).filter(Boolean);
    } catch (e) { return []; }
  };
  const ccAvailable = await readList("/proc/sys/net/ipv4/tcp_available_congestion_control");
  const ccAllowed = await readList("/proc/sys/net/ipv4/tcp_allowed_congestion_control");
  const ccEffective = ccAllowed.length
    ? ccAvailable.filter((a) => ccAllowed.includes(a))
    : ccAvailable;
  return { ccAvailable, ccAllowed, ccEffective };
}
async function getAvailableCongestionAlgos() {
  const cap = await probeCapabilities();
  try {
    await discoverCCModules();
  } catch (e) {  }
  detectedAlgos = [...new Set([...cap.ccAvailable, ...ccModuleNames])].sort();
  return detectedAlgos;
}
const CC_MODULE_GLOBS = [
  "/system/lib/modules/tcp_*.ko*",
  "/vendor/lib/modules/tcp_*.ko*",
  "/vendor_dlkm/lib/modules/tcp_*.ko*",
  "/vendor_dlkm/lib/modules/*/tcp_*.ko*",
  "/system_dlkm/lib/modules/tcp_*.ko*",
  "/system_dlkm/lib/modules/*/tcp_*.ko*",
  "/lib/modules/tcp_*.ko*",
  "/lib/modules/*/tcp_*.ko*"
];
let ccModuleNames = [];

async function discoverCCModules() {
  const globs = CC_MODULE_GLOBS.join(" ");
  const result = await Bridge.exec(
    `for f in ${globs}; do case "$f" in *tcp_*.ko*) [ -e "$f" ] || continue; a="\${f##*/}"; a="\${a%.ko*}"; echo "\${a#tcp_}";; esac; done; true`
  );
  ccModuleNames = [...new Set(String(result.stdout).trim().split(/\s+/).filter(Boolean))];
  return ccModuleNames;
}
let sysctlSupport = {};

async function sysctlKeyExists(key) {
  if (key in sysctlSupport) return sysctlSupport[key];
  try {
    await Bridge.exec(`sysctl -n ${key} >/dev/null 2>&1`);
    sysctlSupport[key] = true;
  } catch (e) {
    sysctlSupport[key] = false;
  }
  return sysctlSupport[key];
}
async function probeSysctlSupport() {
  const keys = new Set(["net.ipv4.tcp_congestion_control"]);
  if (optionsSchema?.options) {
    for (const opt of Object.values(optionsSchema.options)) {
      optKeys(opt).forEach((k) => keys.add(k));
    }
  }
  if (tcpPresets?.length) {
    for (const p of tcpPresets) {
      Object.keys(p.sysctl || {}).forEach((k) => keys.add(k));
      Object.keys(p.base_sysctl || {}).forEach((k) => keys.add(k));
    }
  }
  const valid = [...keys].filter(isValidSysctlKey);
  if (!valid.length) return;
  const script = valid
    .map((k) => `{ sysctl -n ${k} >/dev/null 2>&1 && echo "1:${k}" || echo "0:${k}"; }`)
    .join(";");
  try {
    const r = await Bridge.exec(script);
    String(r.stdout).split("\n").forEach((line) => {
      const m = line.match(/^([01]):(.+)$/);
      if (m) sysctlSupport[m[2]] = m[1] === "1";
    });
  } catch (e) {  }
}
async function tryLoadCCModule(algo) {
  const mod = `tcp_${algo}`;
  const cmd =
    `(modprobe ${mod} 2>/dev/null || ` +
    `insmod /system/lib/modules/${mod}.ko 2>/dev/null || ` +
    `insmod /vendor/lib/modules/${mod}.ko 2>/dev/null || ` +
    `insmod /vendor_dlkm/lib/modules/${mod}.ko 2>/dev/null || ` +
    `insmod /system_dlkm/lib/modules/${mod}.ko 2>/dev/null || ` +
    `insmod /lib/modules/${mod}.ko 2>/dev/null || ` +
    `for p in /vendor_dlkm/lib/modules/*/${mod}.ko /system_dlkm/lib/modules/*/${mod}.ko /lib/modules/*/${mod}.ko; do ` +
    `[ -e "$p" ] && { insmod "$p" 2>/dev/null && break; }; done); true`;
  try {
    await Bridge.exec(cmd);
  } catch (e) { }
}
async function ensureCCWritable(algo) {
  let cap = await probeCapabilities();
  if (cap.ccEffective.includes(algo)) return { ok: true, how: "ok" };
  let loaded = false;
  if (!cap.ccAvailable.includes(algo)) {
    await tryLoadCCModule(algo);
    loaded = true;
    cap = await probeCapabilities();
  }
  if (cap.ccAvailable.includes(algo) && !cap.ccAllowed.includes(algo)) {
    try {
      await writeSysctl("net.ipv4.tcp_allowed_congestion_control", cap.ccAvailable.join(" "));
    } catch (e) {  }
    cap = await probeCapabilities();
  }
  if (cap.ccEffective.includes(algo)) return { ok: true, how: loaded ? "loaded" : "enabled" };
  return { ok: false, how: null };
}
async function resolveCC(cc, initialCap) {
  if (!cc) return { algo: null, kind: null };
  const cap = initialCap || (await probeCapabilities());
  if (cap.ccEffective.includes(cc.preferred)) return { algo: cc.preferred, kind: "preferred" };
  const pref = await ensureCCWritable(cc.preferred);
  if (pref.ok) return { algo: cc.preferred, kind: pref.how === "loaded" ? "loaded" : "enabled" };
  if (cc.preferred !== cc.fallback) {
    const fb = await ensureCCWritable(cc.fallback);
    if (fb.ok) return { algo: cc.fallback, kind: "fallback" };
  }
  return { algo: null, kind: null };
}
let tcpOpInFlight = false;

async function applyTcp(preset, cardEl) {
  if (tcpOpInFlight) return;
  tcpOpInFlight = true;
  try {
    await applyTcpInner(preset, cardEl);
  } catch (e) {
    showToast(t("toastTcpError"));
  } finally {
    tcpOpInFlight = false;
  }
}

async function applyTcpInner(preset, cardEl) {
  hideTcpPreview();
  markTcpSelected(cardEl);

  const presetName = pick(preset.name);

  const cap = await probeCapabilities();
  const cc = preset.congestion_control;
  const ccRes = await resolveCC(cc, cap);
  const resolvedCC = ccRes.algo;

  const targetMap = { ...(preset.base_sysctl || {}), ...preset.sysctl };
  if (resolvedCC && isValidSysctlValue(resolvedCC)) {
    targetMap["net.ipv4.tcp_congestion_control"] = resolvedCC;
  }
  const resolution = [];
  const avoidKeys = preset.avoid || [];
  if (cc && resolvedCC && ccRes.kind === "fallback") {
    resolution.push({ kind: "fallback", key: "net.ipv4.tcp_congestion_control", value: resolvedCC, note: cc.preferred });
  } else if (cc && resolvedCC && ccRes.kind === "loaded") {
    resolution.push({ kind: "loaded", key: "net.ipv4.tcp_congestion_control", value: resolvedCC, note: cc.preferred });
  } else if (cc && resolvedCC && ccRes.kind === "enabled") {
    resolution.push({ kind: "enabled", key: "net.ipv4.tcp_congestion_control", value: resolvedCC, note: cc.preferred });
  }
  avoidKeys.forEach((k) => {
    if (Object.prototype.hasOwnProperty.call(preset.sysctl, k)) {
      resolution.push({ kind: "avoid", key: k });
    }
  });
  avoidKeys.forEach((k) => { delete targetMap[k]; });

  const appliedMap = {};
  const failed = [];
  let unsupportedCount = 0;
  let persistFailed = false;
  try {
    await Bridge.exec(`mkdir -p ${STATE_DIR}`);
    for (const [key, value] of Object.entries(targetMap)) {
      const isCC = key === "net.ipv4.tcp_congestion_control";
      const override = (isCC || (advancedState[key] === undefined || advancedState[key] === ""))
        ? String(value)
        : advancedState[key];
      if (!isValidSysctlKey(key) || !isValidSysctlValue(override)) {
        failed.push(key);
        resolution.push({ kind: "invalid", key });
        continue;
      }
      if (!(await sysctlKeyExists(key))) {
        unsupportedCount++;
        resolution.push({ kind: "unsupported", key });
        continue;
      }
      try {
        await writeSysctl(key, override);
        const verify = await Bridge.exec(`sysctl -n ${key}`);
        const actual = normalizeSpace(verify.stdout);
        appliedMap[key] = actual;
        if (actual !== normalizeSpace(override)) {
          failed.push(key);
          resolution.push({ kind: "rejected", key, value: override });
        } else {
          resolution.push({ kind: "applied", key, value: actual });
        }
      } catch (e) {
        failed.push(key);
        resolution.push({ kind: "rejected", key, value: override });
      }
    }
    try {
      const lines = [`preset=${preset.id}`];
      for (const [key, value] of Object.entries(appliedMap)) {
        if (isValidSysctlKey(key) && isValidSysctlValue(value)) lines.push(`${key}=${value}`);
      }
      await writeTcpState(lines);
    } catch (e) {
      persistFailed = true;
    }
    try {
      const detailLines = [`preset=${preset.id}`];
      for (const r of resolution) {
        if (r.kind === "applied") detailLines.push(`applied:${r.key}=${r.value}`);
        else if (r.kind === "fallback" || r.kind === "loaded" || r.kind === "enabled") detailLines.push(`${r.kind}:${r.key}=${r.value}:${r.note}`);
        else if (r.kind === "avoid") detailLines.push(`avoid:${r.key}`);
        else if (r.kind === "unsupported") detailLines.push(`unsupported:${r.key}`);
        else if (r.kind === "invalid") detailLines.push(`invalid:${r.key}`);
        else if (r.kind === "rejected") detailLines.push(`rejected:${r.key}=${r.value}`);
      }
      await writeTcpResolution(detailLines);
    } catch (e) {  }
    if (resolution.some((r) => r.key === "net.ipv4.tcp_congestion_control" && r.kind === "applied") &&
        Object.prototype.hasOwnProperty.call(advancedState, "net.ipv4.tcp_congestion_control")) {
      delete advancedState["net.ipv4.tcp_congestion_control"];
      try {
        await persistAdvancedState();
      } catch (e) {
        persistFailed = true;
      }
    }

    if (failed.length === 0) {
      showToast(persistFailed
        ? t("toastTcpNotSaved", { name: presetName })
        : unsupportedCount
          ? t("toastTcpAdapted", { name: presetName, count: unsupportedCount })
          : t("toastTcpApplied", { name: presetName }));
    } else if (Object.keys(appliedMap).length > failed.length) {
      showToast(t("toastTcpPartial", { name: presetName, count: failed.length }));
    } else {
      showToast(t("toastTcpError"));
    }

    await syncAdvancedFromSysctl(appliedMap);
    renderTcpResolution(resolution);
  } catch (e) {
    showToast(t("toastTcpError"));
  }
}
const optInstances = {};
const optMeta = {};
let optionsSchema = null;
let advancedState = {};

function optKeys(opt) {
  return opt.sysctls || [opt.sysctl];
}

function registerInstance(optId, el, type, extra = {}) {
  (optInstances[optId] ||= []).push({ el, type, ...extra });
}

function updateExtras(optId, value) {
  const meta = optMeta[optId];
  (optInstances[optId] || []).forEach(({ hintEl, detailEl }) => {
    if (hintEl) {
      const v = meta?.rawValues.find((x) => x.value === value);
      hintEl.textContent = v?.hint ? (v.custom ? v.hint : pick(v.hint)) : "";
      hintEl.style.display = v?.hint ? "block" : "none";
    }
    if (detailEl) detailEl.textContent = formatTriplet(value);
  });
  if (meta?.valueEl) {
    const v = normalizeSpace(value);
    meta.valueEl.textContent = v;
    meta.valueEl.style.display = v ? "" : "none";
  }
}

function setInstancesValue(optId, value) {
  const norm = normalizeSpace(value);
  (optInstances[optId] || []).forEach(({ el, type }) => {
    if (type === "toggle") { el.checked = value === el.dataset.onValue; return; }
    const match = [...el.options].find((o) => normalizeSpace(o.value) === norm);
    if (match) {
      el.value = match.value;
    } else {
      let custom = el.querySelector('option[data-custom="1"]');
      if (!custom) {
        custom = document.createElement("option");
        custom.dataset.custom = "1";
        custom.textContent = t("custom");
        el.prepend(custom);
      }
      custom.value = value;
      el.value = value;
    }
  });
  updateExtras(optId, value);
}

async function readCurrentValue(opt) {
  const keys = optKeys(opt);
  const parts = [];
  for (const key of keys) {
    if (advancedState[key] !== undefined) {
      parts.push(advancedState[key]);
      continue;
    }
    try {
      const r = await Bridge.exec(`sysctl -n ${key}`);
      parts.push(normalizeSpace(r.stdout));
    } catch (e) {
      parts.push(opt.type === "toggle" ? opt.offValue : "");
    }
  }
  return parts.join(",");
}

function withCustomFallback(values, currentValue) {
  if (values.some((v) => normalizeSpace(v.value) === normalizeSpace(currentValue))) return values;
  return [{ label: t("customCurrent"), value: currentValue, custom: true }, ...values];
}

async function syncAdvancedFromSysctl(sysctlMap) {
  if (!optionsSchema || !optionsSchema.options) return;
  const touched = new Set();
  Object.keys(sysctlMap).forEach((key) => {
    const optId = Object.keys(optionsSchema.options)
      .find((id) => optKeys(optionsSchema.options[id]).includes(key));
    if (optId) touched.add(optId);
  });
  for (const optId of touched) {
    const opt = optionsSchema.options[optId];
    const v = await readCurrentValue(opt);
    setInstancesValue(optId, v);
  }
}

async function applyOption(optId, opt, value) {
  if (tcpOpInFlight) return;
  tcpOpInFlight = true;
  try {
    await applyOptionInner(optId, opt, value);
  } catch (e) {
    showToast(t("toastOptError", { name: pick(opt.name) }));
  } finally {
    tcpOpInFlight = false;
  }
}

async function applyOptionInner(optId, opt, value) {
  const keys = optKeys(opt);
  const parts = value.split(",").map(normalizeSpace);
  const optName = pick(opt.name);
  if (keys.length !== parts.length ||
      keys.some((k) => !isValidSysctlKey(k)) ||
      parts.some((p) => !isValidSysctlValue(p))) {
    return;
  }
  try {
    if (opt.dynamic && value) {
      const r = await ensureCCWritable(value);
      if (!r.ok) {
        showToast(t("toastCcUnloadable", { name: optName }));
        setInstancesValue(optId, await readCurrentValue(opt));
        return;
      }
    }
    for (let i = 0; i < keys.length; i++) {
      await writeSysctl(keys[i], parts[i]);
    }

    const verifyCmd = keys.map((k) => `sysctl -n ${k}`).join(" ; ");
    const verifyRes = await Bridge.exec(verifyCmd);
    const actualLines = verifyRes.stdout.trim().split("\n").map(normalizeSpace).filter(Boolean);
    const actual = actualLines.length === keys.length ? actualLines : parts;
    const mismatch = keys.some((_, i) => actual[i] !== parts[i]);
    const finalValue = actual.join(",");

    keys.forEach((k, i) => {
      if (isValidSysctlValue(actual[i])) advancedState[k] = actual[i];
      else delete advancedState[k];
    });
    setInstancesValue(optId, finalValue);
    markTcpSelected(null);
    await persistAdvancedState();

    showToast(mismatch
      ? t("toastOptMismatch", { name: optName })
      : t("toastOptApplied", { name: optName }));
  } catch (e) {
    showToast(e instanceof PersistError
      ? t("toastOptNotSaved", { name: optName })
      : t("toastOptError", { name: optName }));
  }
}
function unsupportedNote(opt, keys) {
  const note = document.createElement("div");
  note.className = "option-unsupported-note";
  const cfg = opt.config ? `${opt.config} · ` : "";
  note.textContent = `${t("optUnsupported")} · ${cfg}${keys.join(", ")}`;
  note.title = t("optUnsupportedTitle", { keys: keys.join(", ") });
  note.setAttribute("role", "note");
  return note;
}

function renderToggle(container, optId, opt, uidSuffix, currentValue, unsupportedKeys = []) {
  const row = document.createElement("div");
  row.className = "option-row";
  row.innerHTML = `
    <span class="option-label">${pick(opt.name)}</span>
    <label class="switch">
      <input type="checkbox" id="opt-${optId}-${uidSuffix}" data-on-value="${opt.onValue}" data-off-value="${opt.offValue}">
      <span class="slider"></span>
    </label>`;
  const input = row.querySelector("input");
  input.checked = currentValue === opt.onValue;
  input.setAttribute("aria-label", pick(opt.name));
  if (unsupportedKeys.length) {
    input.disabled = true;
    row.classList.add("is-unsupported");
    container.appendChild(unsupportedNote(opt, unsupportedKeys));
  }
  input.addEventListener("change", () => {
    applyOption(optId, opt, input.checked ? opt.onValue : opt.offValue);
  });
  registerInstance(optId, input, "toggle");
  container.appendChild(row);
}

function formatTriplet(value) {
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 3) return value;
  const locale = I18n.getLang() === "en" ? "en" : "es";
  const [min, def, max] = parts.map((n) => Number(n).toLocaleString(locale));
  return t("bufferDetail", { min, def, max });
}

function renderSelect(container, optId, opt, uidSuffix, currentValue, rawValues, unsupportedKeys = []) {
  const values = withCustomFallback(rawValues, currentValue);
  optMeta[optId] = { rawValues, opt };
  const row = document.createElement("div");
  row.className = "option-row";
  const optionsHtml = values.map((v) =>
    `<option value="${v.value}" ${v.custom ? 'data-custom="1"' : ""} ${v.value === currentValue ? "selected" : ""}>${v.custom ? v.label : pick(v.label)}</option>`
  ).join("");
  row.innerHTML = `
    <span class="option-label">${pick(opt.name)}</span>
    ${opt.global ? '<span class="cc-value"></span>' : ""}
    <select id="opt-${optId}-${uidSuffix}" class="option-select">${optionsHtml}</select>`;
  const select = row.querySelector("select");
  select.setAttribute("aria-label", pick(opt.name));
  const valueEl = row.querySelector(".cc-value");
  if (valueEl) {
    const v = normalizeSpace(currentValue);
    valueEl.textContent = v;
    valueEl.style.display = v ? "" : "none";
    optMeta[optId].valueEl = valueEl;
  }
  container.appendChild(row);

  let hintEl = null;
  if (rawValues.some((v) => v.hint)) {
    hintEl = document.createElement("div");
    hintEl.className = "option-hint";
    container.appendChild(hintEl);
  }
  let detailEl = null;
  if (opt.format === "triplet") {
    detailEl = document.createElement("div");
    detailEl.className = "option-detail";
    container.appendChild(detailEl);
  }

  if (unsupportedKeys.length) {
    select.disabled = true;
    row.classList.add("is-unsupported");
    container.appendChild(unsupportedNote(opt, unsupportedKeys));
  }

  select.addEventListener("change", () => applyOption(optId, opt, select.value));
  registerInstance(optId, select, "select", { hintEl, detailEl });
  updateExtras(optId, currentValue);
}

async function readIntSysctl(key) {
  try {
    const r = await Bridge.exec(`sysctl -n ${key}`);
    const n = parseInt(normalizeSpace(r.stdout), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (e) {
    return null;
  }
}

async function computeBufferValues(opt) {
  const currentRaw = await readIntTriplet(opt.sysctl);
  const ceiling = await readIntSysctl(opt.capability_sysctl);

  if (!currentRaw) {
    return [];
  }
  const [curMin, curDef, curMax] = currentRaw;
  const cap = ceiling || curMax;

  const balancedMax = Math.max(curMax, Math.min(curMax * 2, cap));
  const balancedDef = Math.min(Math.max(curDef, Math.round(balancedMax / 8)), balancedMax);

  const highMax = cap;
  const highDef = Math.min(Math.max(curDef * 2, Math.round(highMax / 6)), highMax);

  const locale = I18n.getLang() === "en" ? "en" : "es";
  const fmt = (n) => n.toLocaleString(locale);
  const values = [
    {
      label: t("bufferCurrentLabel"),
      value: `${curMin} ${curDef} ${curMax}`,
      custom: true,
      hint: t("bufferCurrentHint")
    },
    {
      label: t("bufferBalancedLabel"),
      value: `${curMin} ${balancedDef} ${balancedMax}`,
      custom: true,
      hint: t("bufferBalancedHint", { cap: fmt(cap) })
    },
    {
      label: t("bufferHighLabel"),
      value: `${curMin} ${highDef} ${highMax}`,
      custom: true,
      hint: ceiling
        ? t("bufferHighHintKnown", { sysctl: opt.capability_sysctl, cap: fmt(cap) })
        : t("bufferHighHintUnknown", { sysctl: opt.capability_sysctl, cap: fmt(cap) })
    }
  ];
  const seen = new Set();
  return values.filter((v) => {
    const norm = normalizeSpace(v.value);
    if (seen.has(norm)) return false;
    seen.add(norm);
    return true;
  });
}

async function readIntTriplet(key) {
  try {
    const r = await Bridge.exec(`sysctl -n ${key}`);
    const parts = normalizeSpace(r.stdout).split(" ").map((n) => parseInt(n, 10));
    return parts.length === 3 && parts.every(Number.isFinite) ? parts : null;
  } catch (e) {
    return null;
  }
}

async function renderOption(container, optId, uidSuffix) {
  const opt = optionsSchema.options[optId];
  const currentValue = await readCurrentValue(opt);
  const unsupportedKeys = optKeys(opt).filter((k) => sysctlSupport[k] === false);

  if (opt.type === "toggle") {
    renderToggle(container, optId, opt, uidSuffix, currentValue, unsupportedKeys);
  } else if (opt.adaptive === "buffer") {
    const values = await computeBufferValues(opt);
    renderSelect(container, optId, opt, uidSuffix, currentValue, values, unsupportedKeys);
  } else if (opt.dynamic) {
    const values = detectedAlgos.length
      ? detectedAlgos.map((a) => ({ label: a, value: a, custom: true }))
      : [];
    renderSelect(container, optId, opt, uidSuffix, currentValue, values, unsupportedKeys);
  } else {
    renderSelect(container, optId, opt, uidSuffix, currentValue, opt.values, unsupportedKeys);
  }
}

async function loadTcpCategories() {
  const globalContainer = document.getElementById("congestionControlRow");
  const container = document.getElementById("tcpCategories");
  container.innerHTML = `<div class="hint">${t("detecting")}</div><div class="skeleton"></div><div class="skeleton"></div>`;
  globalContainer.innerHTML = '<div class="skeleton"></div>';

  await loadAdvancedState();
  const res = await fetch("config/tcp-options.json");
  optionsSchema = await res.json();
  await probeSysctlSupport();

  try {
    await getAvailableCongestionAlgos();
  } catch (e) {  }

  globalContainer.innerHTML = "";
  const globalOptId = Object.keys(optionsSchema.options).find((id) => optionsSchema.options[id].global);
  if (globalOptId) await renderOption(globalContainer, globalOptId, "global");

  container.innerHTML = "";

  for (const cat of optionsSchema.categories) {
    const details = document.createElement("details");
    details.className = "category";
    const summary = document.createElement("summary");
    summary.innerHTML = `<span class="cat-icon">${icon(cat.icon)}</span> ${pick(cat.name)}`;
    details.appendChild(summary);
    const body = document.createElement("div");
    body.className = "category-body";
    details.appendChild(body);
    container.appendChild(details);

    for (const optId of cat.options) {
      await renderOption(body, optId, cat.id);
    }
  }
}
function setStat(id, value, empty = false) {
  const el = document.getElementById(id);
  if (!el) return;
  const text = value ?? t("dashUnknown");
  if (empty) {
    el.innerHTML = `<span class="badge is-empty">${text}</span>`;
  } else {
    el.textContent = text;
  }
}

async function refreshDashboard() {
  const spinner = document.getElementById("dashSpinner");
  if (spinner) spinner.hidden = false;
  setStat("dashPresetValue", t("dashUnknown"), true);
  setStat("dashDnsValue", t("dashUnknown"), true);
  setStat("dashCcValue", t("dashUnknown"), true);
  setStat("dashBackupValue", t("dashUnknown"), true);
  try {
    const mode = await Bridge.exec("settings get global private_dns_mode");
    const dns = await Bridge.exec("settings get global private_dns_specifier");
    const modeRaw = mode.stdout.trim();
    const dnsRaw = dns.stdout.trim();
    const dnsLabel = modeRaw === "off"
      ? t("dnsOffValue")
      : (dnsRaw && dnsRaw !== "null" ? dnsRaw : t("dnsNotSet"));
    setStat("dashDnsValue", dnsLabel, dnsLabel === t("dnsNotSet"));
  } catch (e) {  }
  try {
    const cc = await Bridge.exec("sysctl -n net.ipv4.tcp_congestion_control");
    const ccValue = cc.stdout.trim();
    setStat("dashCcValue", ccValue || t("dashUnknown"), !ccValue);
  } catch (e) {  }
  try {
    const state = await Bridge.exec(`cat ${STATE_DIR}/tcp.state 2>/dev/null || true`);
    const id = extractPresetId(state.stdout);
    const preset = tcpPresets.find((x) => x.id === id);
    if (preset) {
      setStat("dashPresetValue", pick(preset.name));
    } else if (id) {
      setStat("dashPresetValue", id);
    } else {
      setStat("dashPresetValue", t("dashPresetNone"), true);
    }
  } catch (e) {
    setStat("dashPresetValue", t("dashPresetNone"), true);
  }
  const simulated = !Bridge.isNative;
  setStat("dashModeValue",
    simulated ? t("statusBridgeSimulated") : t("statusBridgeNative"),
    simulated);
  try {
    const backup = await Bridge.exec(`test -f ${STATE_DIR}/sysctl_backup.state && echo 1 || echo 0`);
    const backedUp = backup.stdout.trim() === "1";
    setStat("dashBackupValue", backedUp ? t("dashBackupYes") : t("dashBackupNo"), !backedUp);
  } catch (e) {
    setStat("dashBackupValue", t("dashBackupNo"), true);
  }
  if (spinner) spinner.hidden = true;
}

document.getElementById("gotoTcp")?.addEventListener("click", () => showTab("tcp"));
document.getElementById("gotoDns")?.addEventListener("click", () => showTab("dns"));

document.getElementById("refreshStatus").addEventListener("click", refreshStatus);
initNetworkTest();
document.getElementById("tcpPreviewCancel").addEventListener("click", hideTcpPreview);
document.getElementById("tcpPreviewApply").addEventListener("click", () => {
  if (previewPreset && !document.getElementById("tcpPreviewApply").disabled) {
    applyTcp(previewPreset, previewCard);
  }
});

applyStaticTranslations();
showTab("dashboard");
loadDnsProfiles();
loadTcpPresets().then(() => refreshDashboard());
loadTcpCategories();
loadTcpResolution();
