import { linkParts } from "@/lib/domain/invitations";

/** Text whose web addresses can be tapped. */
export function Linked({ text }: { text: string }) {
  return linkParts(text).map((p, i) =>
    p.href ? (
      <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow" className="break-all font-medium underline underline-offset-2">
        {p.text}
      </a>
    ) : (
      p.text
    )
  );
}
