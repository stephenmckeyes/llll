"use client";

// Keeps today's activity notices in step with the app: coming back clears the
// ones that are done; leaving puts back any still open. Does nothing unless
// notifications are on for this device.

import { useEffect } from "react";

export async function syncTodayNotices(reshow: boolean) {
  if (!("serviceWorker" in navigator) || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  if (!(await reg?.pushManager?.getSubscription())) return;
  reg?.active?.postMessage({ type: "today", reshow });
}

export function TodayNotices() {
  useEffect(() => {
    const onChange = () =>
      void syncTodayNotices(document.visibilityState === "hidden").catch(() => {});
    void syncTodayNotices(false).catch(() => {});
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return null;
}
