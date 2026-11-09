import { useEffect, useState } from "react";

// Brauzerdə yadda qalan state (panel eni, toolbar mövqeyi). localStorage əlçatan
// olmasa adi state kimi işləyir.
export function useStoredState(key, initial, isValid = () => true) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) {
        const parsed = JSON.parse(raw);
        if (isValid(parsed)) return parsed;
      }
    } catch {
      // localStorage bağlıdır və ya dəyər pozulub: ilkin dəyər qalır.
    }
    return initial;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Saxlamaq alınmasa da state işləyir.
    }
  }, [key, value]);

  return [value, setValue];
}
