export async function loadGoFlyWasm({ wasmPath = "/drone.wasm", wasmExecPath = "/wasm_exec.js" } = {}) {
  if (!window.Go) {
    await loadScript(wasmExecPath);
  }

  if (!window.Go) {
    throw new Error("Go WASM runtime not available. Build with npm run gofly:wasm:build");
  }

  const go = new window.Go();
  const response = await fetch(wasmPath, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to load ${wasmPath}: HTTP ${response.status}`);
  }

  const bytes = await response.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
  go.run(instance);

  const required = ["goflyNew", "goflyTakeoff", "goflyLand", "goflySetTarget", "goflyStep", "goflyState"];
  for (const fn of required) {
    if (typeof window[fn] !== "function") {
      throw new Error(`Missing Go WASM export: ${fn}`);
    }
  }

  return {
    new: (seed = 42) => window.goflyNew(seed),
    takeoff: (height = 20) => window.goflyTakeoff(height),
    land: () => window.goflyLand(),
    setTarget: (x, y, z) => window.goflySetTarget(x, y, z),
    step: (dtMs = 16.67) => window.goflyStep(dtMs),
    state: () => window.goflyState(),
  };
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(script);
  });
}
