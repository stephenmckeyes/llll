"use client";

// An invitation's messages: one chat for everyone going, and a private one
// between each person and the host, so anyone can ask before joining.

import { useCallback, useEffect, useRef, useState } from "react";

import {
  getInvitationChats,
  readInvitationMessages,
  sendInvitationMessage,
  type InvitationMessage,
} from "@/app/actions/invitations";
import type { Invitation } from "@/lib/domain/invitations";

import { MessageBubble } from "../_community-chat";

const POLL_MS = 15000;

type Chat = { id: string | null; label: string; unread: boolean };

export function InvitationChat({
  inv,
  viewerId,
  openWith,
}: {
  inv: Invitation;
  viewerId: string;
  /** Host: jump to the private chat with this person. */
  openWith: { id: string; name: string } | null;
}) {
  const inGroup = inv.iAmGoing || inv.canManage;
  // undefined = nothing picked yet: the first chat.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const [started, setStarted] = useState<Awaited<ReturnType<typeof getInvitationChats>>>([]);
  const [messages, setMessages] = useState<{ chat: string | null; list: InvitationMessage[] } | null>(null);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const [seenOpen, setSeenOpen] = useState(openWith);
  if (openWith !== seenOpen) {
    setSeenOpen(openWith);
    if (openWith) setPicked(openWith.id);
  }
  useEffect(() => {
    if (openWith) sectionRef.current?.scrollIntoView({ block: "center" });
  }, [openWith]);

  const unread = (id: string | null) => started.some((s) => s.threadId === id && s.unread);
  const chats: Chat[] = [
    ...(inGroup ? [{ id: null, label: "Everyone going", unread: unread(null) }] : []),
    ...(inv.canManage
      ? [
          ...started.flatMap((s) => (s.threadId ? [{ id: s.threadId, label: s.name, unread: s.unread }] : [])),
          ...(openWith && !started.some((s) => s.threadId === openWith.id)
            ? [{ id: openWith.id, label: openWith.name, unread: false }]
            : []),
        ]
      : [{ id: viewerId, label: "Host only", unread: unread(viewerId) }]),
  ];
  const chat = chats.find((c) => c.id === picked) ?? chats[0];
  const chatId = chat.id;

  const load = useCallback(async () => {
    const [list, all] = await Promise.all([
      readInvitationMessages(inv.id, chatId),
      getInvitationChats(inv.id),
    ]);
    return { list, all };
  }, [inv.id, chatId]);

  useEffect(() => {
    let live = true;
    const run = async () => {
      if (document.hidden) return;
      const r = await load().catch(() => null);
      if (!live || !r) return;
      setMessages({ chat: chatId, list: r.list });
      setStarted(r.all.map((c) => (c.threadId === chatId ? { ...c, unread: false } : c)));
    };
    void run();
    const t = setInterval(run, POLL_MS);
    window.addEventListener("focus", run);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener("focus", run);
    };
  }, [load, chatId]);

  const list = messages && messages.chat === chatId ? messages.list : null;
  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [list?.length, chatId]);

  async function send() {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await sendInvitationMessage(inv.id, chatId, text);
      if ("error" in res) return setError(res.error);
      setBody("");
      const r = await load();
      setMessages({ chat: chatId, list: r.list });
      setStarted(r.all);
    } catch {
      setError("That didn’t send. Try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section ref={sectionRef} className="flex flex-col gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
      <h3 className="text-sm font-medium">{inGroup ? "Messages" : "Ask the host"}</h3>
      {chats.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {chats.map((c) => (
            <button
              key={c.id ?? "all"}
              type="button"
              aria-pressed={c === chat}
              onClick={() => {
                setPicked(c.id);
                setError(null);
              }}
              className={`min-h-9 max-w-full truncate rounded-full border px-3 text-xs font-medium ${
                c === chat
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                  : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
              }`}
            >
              {c.label}
              {c.unread && c !== chat && (
                <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red-500" aria-label="New" />
              )}
            </button>
          ))}
        </div>
      )}
      {list && list.length > 0 && (
        <div
          ref={boxRef}
          className="max-h-80 overflow-y-auto rounded-md border border-zinc-200 p-3 dark:border-zinc-800"
        >
          <ul className="flex flex-col gap-2">
            {list.map((m) => (
              <MessageBubble key={m.id} mine={m.senderId === viewerId} sender={m.senderName} body={m.body} />
            ))}
          </ul>
        </div>
      )}
      <div className="flex items-end gap-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={1}
          maxLength={2000}
          aria-label={`Message ${chat.label}`}
          placeholder={
            chatId === null ? "Message everyone going" : inv.canManage ? `Message ${chat.label}` : "Only the host sees this"
          }
          className="max-h-32 min-h-11 flex-1 resize-y rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-900 sm:text-sm"
        />
        <button type="button" onClick={() => void send()} disabled={sending || !body.trim()} className="min-h-11 shrink-0 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300">
          {sending ? "Sending…" : "Send"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
