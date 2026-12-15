function encodeBase64Url(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

document.getElementById("send-btn").addEventListener("click", async () => {
  const btn = document.getElementById("send-btn");
  const status = document.getElementById("status");
  const targetOrigin = document.getElementById("target").value;
  btn.disabled = true;
  status.textContent = "Reading item details from current tab...";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url || !tab.url.startsWith("http")) {
      throw new Error("Open a product page over HTTPS first.");
    }
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content_extract.js"],
    });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.__fitcheckExtractCurrentPage(),
    });
    const encoded = encodeBase64Url(result);
    await chrome.tabs.create({ url: `${targetOrigin}/app#import=${encoded}` });
    window.close();
  } catch (err) {
    status.textContent = err instanceof Error ? err.message : "Could not read this tab.";
    btn.disabled = false;
  }
});
