const DEFAULT_URL = "__BACKEND_URL__";
const input = document.getElementById("url");
chrome.storage.local.get("backend").then(({ backend }) => { input.value = backend || DEFAULT_URL; });
document.getElementById("save").addEventListener("click", async () => {
  await chrome.storage.local.set({ backend: input.value.trim() });
  document.getElementById("msg").textContent = "Enregistré. Recharge la page Teams.";
});
