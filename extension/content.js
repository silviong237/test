(() => {
  if (window.top !== window || document.getElementById("souffleur-host")) return;

  const host = document.createElement("div");
  host.id = "souffleur-host";
  host.style.cssText = "position:fixed;z-index:2147483647;top:16px;left:50%;transform:translateX(-50%);";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      .box{width:min(720px,90vw);min-width:320px;min-height:90px;resize:both;overflow:auto;border-radius:16px;
        background:rgba(235,235,235,var(--op,.78));color:#1d1d1f;font:15px/1.45 "Segoe UI",system-ui,sans-serif;
        box-shadow:0 8px 30px rgba(0,0,0,.25);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);}
      .bar{display:flex;align-items:center;gap:8px;padding:10px 14px;cursor:move;user-select:none}
      .dot{width:8px;height:8px;border-radius:9px;background:#9ca3af}
      .dot.on{background:#22c55e}.dot.live{background:#f59e0b;box-shadow:0 0 8px #f59e0b}
      .title{font-weight:700;letter-spacing:.08em;font-size:12px;color:#555;flex:1}
      button{border:0;background:rgba(255,255,255,.85);color:#333;border-radius:8px;padding:3px 9px;font-size:12px;cursor:pointer}
      button:hover{background:#fff}
      .q{padding:0 18px;font-size:12px;color:#7a5a14;opacity:.9}
      .a{padding:6px 18px 16px;white-space:pre-wrap}
      .muted{color:#888}
    </style>
    <div class="box">
      <div class="bar">
        <span class="dot"></span><span class="title">SOUFFLEUR</span>
        <button data-k="op-">◐-</button><button data-k="op+">◐+</button>
        <button data-k="fs-">A-</button><button data-k="fs+">A+</button>
        <button data-k="close">×</button>
      </div>
      <div class="q"></div>
      <div class="a muted">En attente d'une question... (Alt+S pour masquer)</div>
    </div>`;
  document.documentElement.appendChild(host);

  const box = root.querySelector(".box");
  const dot = root.querySelector(".dot");
  const q = root.querySelector(".q");
  const a = root.querySelector(".a");
  const state = { op: 0.78, fs: 15, x: null, y: null, hidden: false };

  const apply = () => {
    box.style.setProperty("--op", state.op);
    a.style.fontSize = `${state.fs}px`;
    host.style.display = state.hidden ? "none" : "block";
    if (state.x !== null) {
      host.style.left = `${state.x}px`;
      host.style.top = `${state.y}px`;
      host.style.transform = "none";
    }
  };
  const save = () => chrome.storage.local.set({ overlay: state });
  chrome.storage.local.get("overlay").then(({ overlay }) => { Object.assign(state, overlay || {}, { hidden: false }); apply(); });

  root.querySelector(".bar").addEventListener("click", (e) => {
    const k = e.target.dataset?.k;
    if (!k) return;
    if (k === "op-") state.op = Math.max(0.2, state.op - 0.1);
    if (k === "op+") state.op = Math.min(1, state.op + 0.1);
    if (k === "fs-") state.fs = Math.max(11, state.fs - 1);
    if (k === "fs+") state.fs = Math.min(32, state.fs + 1);
    if (k === "close") state.hidden = true;
    apply(); save();
  });

  // Drag by the title bar.
  root.querySelector(".bar").addEventListener("pointerdown", (e) => {
    if (e.target.tagName === "BUTTON") return;
    const r = host.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (ev) => { state.x = ev.clientX - dx; state.y = ev.clientY - dy; apply(); };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); save(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });

  const toggle = () => { state.hidden = !state.hidden; apply(); };
  window.addEventListener("keydown", (e) => { if (e.altKey && e.key.toLowerCase() === "s") { e.preventDefault(); toggle(); } }, true);

  let last = "";
  const poll = () => {
    chrome.runtime.sendMessage({ type: "live" }, (res) => {
      if (chrome.runtime.lastError || !res?.ok) { dot.className = "dot"; return; }
      const d = res.data;
      dot.className = `dot ${d.streaming ? "live" : "on"}`;
      const key = d.question + "|" + d.answer;
      if (key === last) return;
      last = key;
      q.textContent = d.question || "";
      const silent = (d.answer || "").trim() === "—";
      a.className = `a ${d.answer && !silent ? "" : "muted"}`;
      a.textContent = d.answer && !silent ? d.answer : "En attente d'une question... (Alt+S pour masquer)";
    });
  };
  setInterval(poll, 500);
})();
