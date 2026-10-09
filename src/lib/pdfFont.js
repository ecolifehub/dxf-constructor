let regularCache = null;
let boldCache = null;

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchFontBase64(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font fetch failed: ${res.status}`);
  const buf = await res.arrayBuffer();
  return arrayBufferToBase64(buf);
}

export async function registerFonts(pdf) {
  if (!regularCache) {
    regularCache = await fetchFontBase64(
      "https://cdn.jsdelivr.net/gh/openmaptiles/fonts@master/roboto/Roboto-Regular.ttf"
    );
  }
  if (!boldCache) {
    boldCache = await fetchFontBase64(
      "https://cdn.jsdelivr.net/gh/openmaptiles/fonts@master/roboto/Roboto-Bold.ttf"
    );
  }
  pdf.addFileToVFS("Roboto-Regular.ttf", regularCache);
  pdf.addFileToVFS("Roboto-Bold.ttf", boldCache);
  pdf.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  pdf.addFont("Roboto-Bold.ttf", "Roboto", "bold");
}