import I18n from "./i18n.js";
import Bridge from "./bridge.js";
import { STATE_DIR, escapeHtml } from "./core.js";

const { t } = I18n;

export function parseTcpResolution(content) {
  const result = { preset: "", entries: [] };
  for (const line of String(content).split("\n")) {
    if (line.startsWith("preset=")) {
      result.preset = line.slice("preset=".length).trim();
      continue;
    }
    const match = line.match(/^(applied|fallback|loaded|enabled|avoid|unsupported|invalid|rejected):/);
    if (!match) continue;

    const kind = match[1];
    const rest = line.slice(kind.length + 1);
    if (["applied", "rejected", "fallback", "loaded", "enabled"].includes(kind)) {
      const equals = rest.indexOf("=");
      const key = rest.slice(0, equals);
      const restValue = rest.slice(equals + 1);
      if (["fallback", "loaded", "enabled"].includes(kind)) {
        const colon = restValue.indexOf(":");
        result.entries.push({
          kind,
          key,
          value: colon >= 0 ? restValue.slice(0, colon) : restValue,
          note: colon >= 0 ? restValue.slice(colon + 1) : ""
        });
      } else {
        result.entries.push({ kind, key, value: restValue });
      }
    } else {
      result.entries.push({ kind, key: rest });
    }
  }
  return result;
}

export function renderTcpResolution(resolution) {
  const details = document.getElementById("tcpResolution");
  const body = document.getElementById("tcpResolutionBody");
  const sub = document.getElementById("dashPresetSub");
  if (!details || !body) return;

  const entries = Array.isArray(resolution)
    ? resolution
    : parseTcpResolution(resolution).entries;
  const notes = entries.filter((entry) =>
    ["fallback", "loaded", "enabled"].includes(entry.kind)
  );
  const omitted = entries.filter((entry) =>
    !["applied", "fallback", "loaded", "enabled"].includes(entry.kind)
  );

  if (sub) {
    sub.textContent = omitted.length
      ? `${omitted.length} ${t("tcpResolutionOmitted")}`
      : "";
  }
  if (notes.length === 0 && omitted.length === 0) {
    details.hidden = true;
    return;
  }
  details.hidden = false;

  body.innerHTML = [...notes, ...omitted].map((entry) => {
    const isNote = ["fallback", "loaded", "enabled"].includes(entry.kind);
    const reason = t(
      `tcpResolution${entry.kind}`,
      isNote ? { from: entry.note, to: entry.value } : null
    );
    return (
      '<div class="res-line res-' + entry.kind + '">' +
      `<span class="res-icon">${isNote ? "↪" : "✕"}</span>` +
      `<span class="res-key"><code>${escapeHtml(entry.key)}</code></span>` +
      `<span class="res-reason">${reason}</span></div>`
    );
  }).join("");
}

export async function loadTcpResolution() {
  try {
    const result = await Bridge.exec(
      `cat ${STATE_DIR}/tcp.resolution 2>/dev/null || true`
    );
    renderTcpResolution(parseTcpResolution(result.stdout));
  } catch (error) {
  }
}
