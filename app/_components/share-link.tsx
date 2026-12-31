"use client";

// "Send it to someone": a link and a picture for people who may not be on Mission (0135).
// The picture is what they'll see, so nothing goes out that you haven't looked at.

import { useEffect, useRef, useState } from "react";

import { makeShareLink, stopShareLink, type MadeLink } from "@/app/actions/share-links";
import type { ShareKind } from "@/lib/domain/share";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";

export function ShareLinkButton({
  kind,
  refId = null,
  className,
  children,
}: {
  kind: ShareKind;
  refId?: string | null;
  className: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children}
      </button>
      {open && <ShareLinkSheet kind={kind} refId={refId} onClose={() => setOpen(false)} />}
    </>
  );
}

const big =
  "min-h-12 w-full rounded-lg bg-zinc-900 px-6 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const small =
  "min-h-12 flex-1 rounded-lg border border-zinc-300 px-3 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900";

export function ShareLinkSheet({ kind, refId, onClose }: { kind: ShareKind; refId: string | null; onClose: () => void }) {
  useBodyScrollLock();
  const [link, setLink] = useState<MadeLink | null>(null);
  const [picture, setPicture] = useState<{ file: File; src: string } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    let live = true;
    let src: string | null = null;
    void (async () => {
      const r = await makeShareLink(kind, refId).catch(() => ({ error: "Couldn't make the link. Check your connection." }));
      if (!live) return;
      if ("error" in r) return setError(r.error);
      setLink(r);
      // Fetched ahead: a phone only opens its share sheet right after a tap.
      const blob = await fetch(`/join/${r.code}/picture`).then((x) => (x.ok ? x.blob() : null)).catch(() => null);
      if (!live || !blob) return;
      src = URL.createObjectURL(blob);
      setPicture({ src, file: new File([blob], "mission.png", { type: "image/png" }) });
    })();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      live = false;
      if (src) URL.revokeObjectURL(src);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [kind, refId]);

  const url = link ? `${window.location.origin}/join/${link.code}` : "";
  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setSaid(done);
    } catch {
      setError(`Copy it by hand: ${url}`);
    }
  }
  async function send() {
    if (!link) return;
    if (!navigator.share) return copy(`${link.message} ${url}`, "Copied the message and the link. Paste it anywhere.");
    // Closing the share sheet without picking anyone isn't an error.
    await navigator.share({ text: link.message, url }).catch(() => {});
  }
  async function sendPicture() {
    if (!picture) return;
    if (navigator.canShare?.({ files: [picture.file] })) return void navigator.share({ files: [picture.file] }).catch(() => {});
    const a = document.createElement("a");
    a.href = picture.src;
    a.download = "mission.png";
    a.click();
    setSaid("Saved the picture.");
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Send it to someone" onClick={onClose} className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center">
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[94svh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl bg-white p-5 pb-8 shadow-xl dark:bg-zinc-950 sm:rounded-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{kind === "friend" ? "Invite a friend" : "Send it to someone"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="tap -mr-1 rounded-md px-2 text-xl leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900">
            ×
          </button>
        </div>
        {off ? (
          <p className="text-zinc-600 dark:text-zinc-400">The link is off. Anyone who opens it sees that it doesn&rsquo;t work any more.</p>
        ) : (
          <>
            <div className="mx-auto aspect-[4/5] h-[44svh] max-w-full overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-900">
              {/* eslint-disable-next-line @next/next/no-img-element -- made on the spot, nothing to optimize */}
              {picture && <img src={picture.src} alt="The picture they'll get" className="h-full w-full object-contain" />}
            </div>
            <button type="button" disabled={!link} onClick={() => void send()} className={big}>
              {link || error ? "Send the link" : "Making your link…"}
            </button>
            <div className="flex gap-2">
              <button type="button" disabled={!link} onClick={() => void copy(url, "Link copied.")} className={small}>
                Copy the link
              </button>
              <button type="button" disabled={!picture} onClick={() => void sendPicture()} className={small}>
                Send as a picture
              </button>
            </div>
            <p aria-live="polite" className="text-center text-sm font-medium text-emerald-700 empty:hidden dark:text-emerald-400">
              {said}
            </p>
            {link && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                They don&rsquo;t need an account to open it. Anyone who joins through it becomes your friend, so send it to people you know. It works until{" "}
                {new Date(link.until).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.{" "}
                <button
                  type="button"
                  onClick={async () => {
                    const r = await stopShareLink(link.code).catch(() => ({ error: "Couldn't turn it off. Try again." }));
                    if ("error" in r) setError(r.error);
                    else setOff(true);
                  }}
                  className="font-medium underline underline-offset-2"
                >
                  Turn it off
                </button>
              </p>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="break-words text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
