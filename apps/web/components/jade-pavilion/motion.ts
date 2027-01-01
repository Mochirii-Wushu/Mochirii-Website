import { useSyncExternalStore } from "react";

const motionKey = "mochirii-jade-reduce-motion";
let inMemoryMotion = false;

function motionSnapshot() {
  try { return localStorage.getItem(motionKey) === "yes"; } catch { return inMemoryMotion; }
}

function subscribeMotion(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(motionKey, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(motionKey, callback);
  };
}

export function setMotion(checked: boolean) {
  inMemoryMotion = checked;
  try { localStorage.setItem(motionKey, checked ? "yes" : "no"); } catch { /* Keep the preference in this page. */ }
  window.dispatchEvent(new Event(motionKey));
}

export function useMotionOff() {
  return useSyncExternalStore(subscribeMotion, motionSnapshot, () => false);
}
