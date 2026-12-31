import { useEffect, useState } from "react";

/** Cleaner phone chrome and scanner-first entry apply below 768px. */
export function usePhoneLayout(enabled: boolean): boolean {
  const [phone, setPhone] = useState(() => enabled && !window.matchMedia("(min-width: 768px)").matches);
  useEffect(() => {
    if (!enabled) {
      setPhone(false);
      return;
    }
    const query = window.matchMedia("(min-width: 768px)");
    const apply = () => setPhone(!query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [enabled]);
  return enabled && phone;
}
