import Bridge from "./bridge.js";
import I18n from "./i18n.js";
import {
  STATE_DIR,
  escapeHtml,
  icon,
  isValidDnsHostname,
  makeClickable,
  setPressed
} from "./core.js";

const { t, pick } = I18n;

function markDnsSelected(card) {
  document.querySelectorAll("#dnsList .card").forEach((candidate) => {
    candidate.classList.remove("selected");
    setPressed(candidate, false);
  });
  card?.classList.add("selected");
  setPressed(card, true);
}

export function markDnsHost(host) {
  const candidates = [...document.querySelectorAll("#dnsList .card")]
    .filter((card) => card.dataset.host && card.dataset.host === host);
  if (candidates.length) {
    markDnsSelected(candidates[0]);
    return;
  }
  if (host === "off") {
    markDnsSelected(document.querySelector("#dnsList .card.off"));
    return;
  }
  const customCard = document.querySelector("#dnsList .card[data-custom]");
  if (customCard) {
    const sub = customCard.querySelector(".sub");
    if (sub) sub.textContent = host;
    markDnsSelected(customCard);
  }
}

async function restoreDnsSelection() {
  const customInput = document.getElementById("customDns");
  try {
    const modeResult = await Bridge.exec("settings get global private_dns_mode");
    const specResult = await Bridge.exec("settings get global private_dns_specifier");
    const mode = modeResult.stdout.trim();
    const spec = specResult.stdout.trim();

    if (mode === "off") {
      markDnsHost("off");
      return;
    }
    if (mode === "hostname") {
      if (spec && spec !== "null") {
        if (customInput && !document.querySelector(`#dnsList .card[data-host="${spec}"]`)) {
          customInput.value = spec;
        }
        markDnsHost(spec);
      } else {
        markDnsSelected(null);
      }
      return;
    }
    if (mode && mode !== "null") {
      markDnsSelected(null);
      return;
    }

    const savedResult = await Bridge.exec(`cat ${STATE_DIR}/dns.state 2>/dev/null || true`);
    const saved = savedResult.stdout.trim();
    if (!saved) return;
    if (saved !== "off" && customInput &&
        !document.querySelector(`#dnsList .card[data-host="${saved}"]`)) {
      customInput.value = saved;
    }
    markDnsHost(saved);
  } catch (error) {
  }
}

export async function applyDns(host) {
  if (!isValidDnsHostname(host)) {
    showToast(t("toastDnsInvalid"));
    return;
  }
  markDnsHost(host);
  const command = [
    `mkdir -p ${STATE_DIR}`,
    `sh ${STATE_DIR}/backup.sh ensure_dns`,
    "settings put global private_dns_mode hostname",
    `settings put global private_dns_specifier ${host}`,
    `echo "${host}" > ${STATE_DIR}/dns.state`
  ].join(" && ");
  try {
    await Bridge.exec(command);
    showToast(t("toastDnsApplied", { host }));
  } catch (error) {
    showToast(t("toastDnsError"));
  }
}

async function applyDnsOff() {
  markDnsHost("off");
  const command = [
    `mkdir -p ${STATE_DIR}`,
    `sh ${STATE_DIR}/backup.sh ensure_dns`,
    "settings put global private_dns_mode off",
    `echo "off" > ${STATE_DIR}/dns.state`
  ].join(" && ");
  try {
    await Bridge.exec(command);
    showToast(t("toastDnsOff"));
  } catch (error) {
    showToast(t("toastDnsOffError"));
  }
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  Bridge.toast(message);
  setTimeout(() => toast.classList.remove("show"), 2200);
}

export async function loadDnsProfiles() {
  const list = document.getElementById("dnsList");
  list.innerHTML = "<div class=\"skeleton\"></div>".repeat(4);
  const response = await fetch("config/dns-profiles.json");
  const profiles = await response.json();
  list.innerHTML = "";

  const offCard = document.createElement("div");
  offCard.className = "card off ripple";
  offCard.dataset.host = "off";
  offCard.innerHTML =
    `<div class="emoji">${icon("🚫")}</div>` +
    `<div class="label">${t("dnsOff")}</div>`;
  makeClickable(offCard, applyDnsOff);
  list.appendChild(offCard);

  profiles.forEach((profile) => {
    const card = document.createElement("div");
    card.className = "card ripple";
    card.dataset.host = profile.host;
    card.innerHTML =
      `<div class="emoji">${icon(profile.icon)}</div>` +
      `<div class="label">${escapeHtml(pick(profile.name))}</div>` +
      `<div class="sub">${escapeHtml(profile.host)}</div>`;
    makeClickable(card, () => applyDns(profile.host));
    list.appendChild(card);
  });

  const customCard = document.createElement("div");
  customCard.className = "card ripple";
  customCard.dataset.custom = "1";
  customCard.innerHTML =
    `<div class="emoji">${icon("⚙")}</div>` +
    `<div class="label">${t("custom")}</div>` +
    `<div class="sub">${t("dnsCustomPlaceholder")}</div>`;
  makeClickable(customCard, () => {
    const host = document.getElementById("customDns").value.trim();
    if (host) applyDns(host);
  });
  list.appendChild(customCard);

  await restoreDnsSelection();
}

document.getElementById("applyCustomDns")?.addEventListener("click", () => {
  const host = document.getElementById("customDns").value.trim();
  if (host) applyDns(host);
});
