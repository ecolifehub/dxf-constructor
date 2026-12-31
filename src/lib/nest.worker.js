// Фоновый поток «Заполнить»: раскладка и «Влезет» считаются здесь, а не в
// окне — страница не замирает, расчёт можно прервать.
import { modelNestJob, nestCapacities } from "@/lib/nestFill";
import { setWorkerLanguage } from "@/lib/i18n";

self.onmessage = (e) => {
  const { id, kind, args, lang } = e.data || {};
  setWorkerLanguage(lang);
  try {
    const result = kind === "caps" ? nestCapacities(...args) : modelNestJob(...args);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
