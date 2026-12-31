"use client";

// ---------------------------------------------------------------------------
// PushSettings — turn push notifications on for THIS device, pick what you get,
// and send yourself a test. On iPhone, push only exists inside the app added to
// the Home Screen, so in Safari we show how to add it instead.
// ---------------------------------------------------------------------------

import { useEffect, useState, useTransition } from "react";

import { formatTime } from "@/lib/ui/format-time";
import { useTimeFormat } from "@/lib/ui/format-time-client";
import {
  removePushSubscription,
  savePushSubscription,
  sendTestPush,
  setPushPref,
  setTodayAt,
  type PushKind,
  type PushPrefs,
} from "@/app/actions/push";

// Half-hour steps from 4 AM to noon, then the hour until 10 PM.
const TODAY_TIMES = [
  ...Array.from({ length: 17 }, (_, i) => 240 + i * 30),
  ...Array.from({ length: 10 }, (_, i) => 780 + i * 60),
].map((m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 ? "30" : "00"}`);

const KINDS: Array<[PushKind, string]> = [
  ["reminders", "Activity reminders"],
  ["messages", "Messages"],
  ["social", "Friend requests and invitations"],
  ["reviews", "Reviews"],
];

type State = "loading" | "unsupported" | "install" | "blocked" | "off" | "on";

const BTN =
  "min-h-11 touch-manipulation rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50";

export function PushSettings({
  publicKey,
  initialPrefs,
}: {
  publicKey: string | null;
  initialPrefs: PushPrefs;
}) {
  const [state, setState] = useState<State>("loading");
  const [prefs, setPrefs] = useState(initialPrefs);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timeFormat = useTimeFormat();

  useEffect(() => {
    let cancelled = false;
    void detect().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!publicKey || state === "loading") return null;

  const run = (fn: () => Promise<void>) => {
    setError(null);
    setNote(null);
    start(async () => {
      try {
        await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      }
    });
  };

  const turnOn = () =>
    run(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: toBytes(publicKey),
        }));
      const json = sub.toJSON();
      const res = await savePushSubscription({
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      });
      if ("error" in res) {
        await sub.unsubscribe();
        throw new Error(res.error);
      }
      setState("on");
    });

  const turnOff = () =>
    run(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const res = await removePushSubscription(sub.endpoint);
        if ("error" in res) throw new Error(res.error);
        await sub.unsubscribe();
      }
      setState("off");
    });

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Push notifications</h2>

      {state === "unsupported" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This browser can&rsquo;t receive notifications.
        </p>
      )}

      {state === "install" && (
        <div className="text-sm text-zinc-600 dark:text-zinc-400">
          <p>On iPhone, notifications work from the app on your Home Screen:</p>
          <ol className="mt-2 list-decimal pl-5">
            <li>In Safari, tap Share, then Add to Home Screen.</li>
            <li>Open Mission from the new icon.</li>
            <li>Come back to Settings → Notifications and turn them on.</li>
          </ol>
          <p className="mt-2">
            Already on your Home Screen but still seeing this? Remove that icon and add it
            again.
          </p>
        </div>
      )}

      {state === "blocked" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Notifications are blocked for Mission on this device. Allow them in your
          device&rsquo;s or browser&rsquo;s settings, then reopen this page.
        </p>
      )}

      {state === "off" && (
        <button
          type="button"
          onClick={turnOn}
          disabled={pending}
          className={`${BTN} self-start bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300`}
        >
          {pending ? "Turning on…" : "Turn on for this device"}
        </button>
      )}

      {state === "on" && (
        <>
          <div className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {KINDS.map(([kind, label]) => (
              <label
                key={kind}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                {label}
                <input
                  type="checkbox"
                  checked={prefs[kind]}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setPrefs((p) => ({ ...p, [kind]: on }));
                    run(async () => {
                      const res = await setPushPref(kind, on);
                      if ("error" in res) {
                        setPrefs((p) => ({ ...p, [kind]: !on }));
                        throw new Error(res.error);
                      }
                    });
                  }}
                  className="h-5 w-5 accent-zinc-900 dark:accent-zinc-50"
                />
              </label>
            ))}
          </div>
          {prefs.reminders && (
            <label className="flex min-h-11 flex-wrap items-center justify-between gap-2 text-sm">
              Send the day&rsquo;s activities at
              <select
                value={prefs.today_at ?? ""}
                onChange={(e) => {
                  const next = e.target.value || null;
                  const before = prefs.today_at;
                  setPrefs((p) => ({ ...p, today_at: next }));
                  run(async () => {
                    const res = await setTodayAt(next);
                    if ("error" in res) {
                      setPrefs((p) => ({ ...p, today_at: before }));
                      throw new Error(res.error);
                    }
                  });
                }}
                className="min-h-11 rounded-md border border-zinc-300 bg-white px-2 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm"
              >
                {TODAY_TIMES.map((t) => (
                  <option key={t} value={t}>
                    {formatTime(t, timeFormat)}
                  </option>
                ))}
                <option value="">Never, only reminders I set</option>
              </select>
              <span className="w-full text-xs text-zinc-500">
                Each one stays on your phone until it&rsquo;s done. Swipe one away early and it
                comes back after you next use Mission.
              </span>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const res = await sendTestPush();
                  if ("error" in res) throw new Error(res.error);
                  setNote("Sent. It should arrive within a minute.");
                })
              }
              className={`${BTN} border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900`}
            >
              Send a test
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={turnOff}
              className={`${BTN} text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900`}
            >
              Turn off
            </button>
          </div>
        </>
      )}

      {note && <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">{note}</p>}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}

async function detect(): Promise<State> {
  const supported =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) {
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return ios ? "install" : "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  // Re-save so the device belongs to whoever is signed in now.
  const json = sub.toJSON();
  const res = await savePushSubscription({
    endpoint: sub.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
  }).catch(() => null);
  return res && "ok" in res ? "on" : "off";
}

function toBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
