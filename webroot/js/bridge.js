

const Bridge = (() => {
  let callbackCounter = 0;
  const isNative = typeof window.ksu !== "undefined";


  function exec(cmd) {
    return new Promise((resolve, reject) => {
      if (!isNative) {
        console.warn("[NetBoost] ksu no disponible, modo simulado:", cmd);
        resolve({ errno: 0, stdout: "", stderr: "(simulado - sin root)" });
        return;
      }
      const cbName = `netboost_cb_${Date.now()}_${callbackCounter++}`;
      window[cbName] = (errno, stdout, stderr) => {
        delete window[cbName];
        if (errno === 0) resolve({ errno, stdout, stderr });
        else reject({ errno, stdout, stderr });
      };
      try {
        window.ksu.exec(cmd, "{}", cbName);
      } catch (e) {
        delete window[cbName];
        reject({ errno: -1, stdout: "", stderr: String(e) });
      }
    });
  }

  function toast(message) {
    if (isNative && typeof window.ksu.toast === "function") {
      window.ksu.toast(message);
    } else {
      console.log("[toast]", message);
    }
  }

  return { exec, toast, isNative };
})();

export default Bridge;
