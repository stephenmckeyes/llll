"use client";

// Certificates that run out within 60 days or already did (0123). Dismiss lasts
// until the certificate is changed.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { dismissCertificate } from "@/app/actions/kit";
import { certificateName, certificateState, type Certificate } from "@/lib/domain/kit";

export function CertificatesDue({ due, todayStr }: { due: Certificate[]; todayStr: string }) {
  const router = useRouter();
  const [gone, setGone] = useState<string[]>([]);
  const shown = due.filter((c) => !gone.includes(c.id));
  if (shown.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold tracking-tight">Certificates to renew</h2>
      <ul className="flex flex-col gap-2">
        {shown.map((c) => (
          <li
            key={c.id}
            className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 px-4 py-3 dark:border-zinc-800"
          >
            <span className="min-w-0 text-sm">
              <span className="block font-medium">{certificateName(c)}</span>
              <span className="block text-xs text-zinc-500">
                {certificateState(c, todayStr) === "expired" ? "Expired" : "Runs out"}{" "}
                {new Date(`${c.expiresOn}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}
              </span>
            </span>
            <span className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={async () => {
                  setGone((g) => [...g, c.id]);
                  const r = await dismissCertificate(c.id).catch(() => null);
                  if (!r || "error" in r) setGone((g) => g.filter((x) => x !== c.id));
                  else router.refresh();
                }}
                className="min-h-11 touch-manipulation rounded-md px-3 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                Dismiss
              </button>
              <Link
                href="/levels/certificates"
                className="flex min-h-11 items-center rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
              >
                Update
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
