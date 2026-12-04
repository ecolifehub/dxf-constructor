// Ortaq fayl çıxışı: ixrac funksiyaları faylı birbaşa yükləmir, `deliverFile`-a verir.
// `collectFiles` içində fayllar yüklənmir, siyahıya yığılır (e-poçt əlavələri üçün).
let sink = null;
let busy = Promise.resolve();

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function deliverFile(blob, filename) {
  if (sink) sink.push({ filename, blob });
  else downloadBlob(blob, filename);
}

// Çağırışlar növbə ilə işləyir: iki yığım eyni vaxtda bir-birinin fayllarını almır.
export function collectFiles(fn) {
  const run = async () => {
    const list = [];
    sink = list;
    try {
      await fn();
    } finally {
      sink = null;
    }
    return list;
  };
  const result = busy.then(run, run);
  busy = result.catch(() => {});
  return result;
}
