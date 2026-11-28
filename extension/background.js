const DEFAULT_URL = "__BACKEND_URL__";

async function backendUrl() {
  const { backend } = await chrome.storage.local.get("backend");
  return (backend || DEFAULT_URL).replace(/\/$/, "");
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type !== "live") return;
  backendUrl()
    .then((url) => fetch(`${url}/api/live`, { cache: "no-store" }))
    .then((r) => r.json())
    .then((data) => reply({ ok: true, data }))
    .catch(() => reply({ ok: false }));
  return true;
});
