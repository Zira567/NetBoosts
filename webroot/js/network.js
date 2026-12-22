import Bridge from "./bridge.js";
import I18n from "./i18n.js";

const { t } = I18n;
const PING_TARGET = "1.1.1.1";
const DOWNLOAD_URL = "https://speed.cloudflare.com/__down?bytes=10000000";
const UPLOAD_URL = "https://speed.cloudflare.com/__up";
const UPLOAD_SIZE_MB = 3;
const JS_TIMEOUT_MS = 35000;

let state = "empty";
let lastResults = null;
let abortTimer = null;

export function getNetworkTestState() {
  return state;
}

export function formatNetworkValue(value) {
  return String(Number(value).toFixed(1));
}

export function parsePing(stdout) {
  const times = [...String(stdout).matchAll(/time=([0-9]+(?:\.[0-9]+)?)\s*ms/g)]
    .map((match) => parseFloat(match[1]))
    .filter((value) => Number.isFinite(value) && value >= 0);
  if (!times.length) return null;

  const ping = times.reduce((sum, value) => sum + value, 0) / times.length;
  let jitter = 0;
  if (times.length > 1) {
    let sum = 0;
    for (let index = 1; index < times.length; index++) {
      sum += Math.abs(times[index] - times[index - 1]);
    }
    jitter = sum / (times.length - 1);
  }
  return { ping, jitter };
}

export function parseCurl(stdout) {
  const parts = String(stdout).trim().split(/\s+/);
  if (parts.length < 2 || parts[0] !== "200") return null;
  const speed = parseFloat(parts[1]);
  if (!Number.isFinite(speed) || speed <= 0) return null;
  return (speed * 8) / 1e6;
}

async function execSafe(command) {
  try {
    const result = await Bridge.exec(command);
    return result.stdout;
  } catch (error) {
    return "";
  }
}

async function runTest() {
  const pingOutput = await execSafe(
    `ping -c 5 -W 1 -i 0.2 ${PING_TARGET} 2>&1`
  );
  const pingData = parsePing(pingOutput);

  let download = null;
  let upload = null;
  const tool = (await execSafe("(command -v curl || true) 2>/dev/null")).trim();
  if (tool) {
    const downloadOutput = await execSafe(
      `curl -s -L --max-time 12 -o /dev/null -w '%{http_code} %{speed_download}' '${DOWNLOAD_URL}' 2>/dev/null`
    );
    download = parseCurl(downloadOutput);

    const uploadOutput = await execSafe(
      `TMP=/data/local/tmp/netboost_up.$$.bin; ` +
      `dd if=/dev/zero of=$TMP bs=1M count=${UPLOAD_SIZE_MB} 2>/dev/null; ` +
      `curl -s --max-time 12 -o /dev/null -w '%{http_code} %{speed_upload}' -X POST --data-binary @$TMP '${UPLOAD_URL}' 2>/dev/null; ` +
      `rm -f $TMP`
    );
    upload = parseCurl(uploadOutput);
  }

  return {
    ping: pingData?.ping ?? null,
    jitter: pingData?.jitter ?? null,
    download,
    upload
  };
}

function renderValues(results) {
  const set = (id, value, unitKey) => {
    const element = document.getElementById(id);
    if (!element) return;
    element.textContent = value == null
      ? t("networkUnavailable")
      : `${formatNetworkValue(value)} ${t(unitKey)}`;
  };
  set("netPerfDownload", results.download, "networkMbps");
  set("netPerfUpload", results.upload, "networkMbps");
  set("netPerfPing", results.ping, "networkMs");
  set("netPerfJitter", results.jitter, "networkMs");
}

export function setNetworkTestState(nextState, options = {}) {
  state = nextState;
  const empty = document.getElementById("netPerfEmpty");
  const testing = document.getElementById("netPerfTesting");
  const results = document.getElementById("netPerfResults");
  const done = document.getElementById("netPerfDone");
  const error = document.getElementById("netPerfError");
  const button = document.getElementById("netPerfRun");
  const label = document.getElementById("netPerfRunLabel");

  empty.hidden = state !== "empty";
  testing.hidden = state !== "testing";
  results.hidden = state !== "result";
  done.hidden = state !== "result";
  error.hidden = state !== "error";
  button.disabled = state === "testing";
  if (label) {
    label.textContent = t(
      state === "result" || state === "error"
        ? "networkRetest"
        : "networkTestSpeed"
    );
  }
  if (state === "error") {
    error.textContent = options.errorText || t("networkError");
  }
  if (state === "result" && lastResults) {
    renderValues(lastResults);
  }
}

export function initNetworkTest() {
  const button = document.getElementById("netPerfRun");
  button.addEventListener("click", async () => {
    if (state === "testing") return;
    setNetworkTestState("testing");
    clearTimeout(abortTimer);
    const timedOut = new Promise((resolve, reject) => {
      abortTimer = setTimeout(() => reject(new Error("timeout")), JS_TIMEOUT_MS);
    });
    try {
      const results = await Promise.race([runTest(), timedOut]);
      clearTimeout(abortTimer);
      lastResults = results;
      const anyReal = [results.ping, results.jitter, results.download, results.upload]
        .some((value) => value != null);
      setNetworkTestState(anyReal ? "result" : "error");
    } catch (error) {
      clearTimeout(abortTimer);
      setNetworkTestState("error", { errorText: t("networkTimeout") });
    }
  });
  setNetworkTestState("empty");
}
