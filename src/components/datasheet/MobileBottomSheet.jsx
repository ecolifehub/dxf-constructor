import React, { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

export default function MobileBottomSheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  // CSS keçidi (framer-motion əvəzinə — paket ~110 KB kiçilir): açılanda aşağıdan sürüşür,
  // bağlananda animasiya bitəndən sonra DOM-dan çıxır.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(raf);
    }
    setShown(false);
    const timer = setTimeout(() => setMounted(false), 260);
    return () => clearTimeout(timer);
  }, [open]);

  if (!mounted) return null;

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-50 transition-transform duration-[260ms] ease-out ${shown ? "translate-y-0" : "translate-y-full"}`}
    >
          <div className="bg-white rounded-t-2xl shadow-2xl flex flex-col" style={{ height: "66vh" }}>
            <div className="shrink-0 pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1.5 rounded-full bg-zinc-300" />
            </div>
            <div className="shrink-0 px-4 pb-1.5 flex items-center justify-end">
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-zinc-100 active:bg-zinc-200">
                <ChevronDown className="w-5 h-5 text-zinc-500" />
              </button>
            </div>
            <div
              className="overflow-y-auto overscroll-contain px-4 pb-4"
              style={{ height: "calc(66vh - 56px)", WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}
            >
              {children}
            </div>
          </div>
    </div>
  );
}