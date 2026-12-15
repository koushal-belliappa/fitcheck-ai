# FitCheck AI Browser Extension (Manifest V3)

When cloud servers are blocked from reading a store page (for example HTTP 503 on Amazon or Flipkart), this minimal extension reads only the active product tab you already have open and sends its title, brand, price, images, stock sizes, and size-chart HTML table directly to FitCheck AI.

- Zero browsing history read (`activeTab` + `scripting` only).
- Zero cookies, passwords, or user photos collected.

## Load Unpacked (Chrome / Edge / Brave)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this `extension/` folder.
4. Open any product page (e.g., an `amazon.in` item), click **FitCheck AI Product Reader**, and select **Send this item to FitCheck AI**.
