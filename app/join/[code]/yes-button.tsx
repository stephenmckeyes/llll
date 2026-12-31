"use client";

import { useFormStatus } from "react-dom";

export function YesButton({ children, className }: { children: React.ReactNode; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${className} disabled:opacity-50`}>
      {pending ? "One moment…" : children}
    </button>
  );
}
