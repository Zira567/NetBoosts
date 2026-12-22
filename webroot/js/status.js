import Bridge from "./bridge.js";
import I18n from "./i18n.js";
import { escapeHtml } from "./core.js";

const { t } = I18n;

function renderStatusRow(label, value) {
  const row = document.createElement("div");
  row.className = "status-row";
  row.innerHTML =
    `<span class="status-row-label">${escapeHtml(label)}</span>` +
    `<span class="status-row-value">${escapeHtml(value)}</span>`;
  return row;
}

export async function refreshStatus() {
  const list = document.getElementById("statusList");
  const spinner = document.getElementById("statusSpinner");
  if (spinner) spinner.hidden = false;
  list.innerHTML = "";
  try {
    const mode = await Bridge.exec("settings get global private_dns_mode");
    const dns = await Bridge.exec("settings get global private_dns_specifier");
    const congestion = await Bridge.exec("sysctl -n net.ipv4.tcp_congestion_control");
    const modeRaw = mode.stdout.trim();
    const dnsRaw = dns.stdout.trim();
    const dnsLabel = modeRaw === "off"
      ? t("dnsOffValue")
      : (dnsRaw && dnsRaw !== "null" ? dnsRaw : t("dnsNotSet"));

    list.appendChild(renderStatusRow(t("statusDnsLabel"), dnsLabel));
    list.appendChild(renderStatusRow(
      t("statusCcLabel"),
      congestion.stdout.trim() || t("dashUnknown")
    ));
    list.appendChild(renderStatusRow(
      t("statusBridgeLabel"),
      Bridge.isNative ? t("statusBridgeNative") : t("statusBridgeSimulated")
    ));
  } catch (error) {
    list.innerHTML = `<div class="status-error">${t("statusError")}</div>`;
  }
  if (spinner) spinner.hidden = true;
}
