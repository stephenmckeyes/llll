// Skills: a mix of knowing and doing, in five steps you pick yourself, plus the
// certificates that go with them.

import { byExpiry, certificateName, certificateState, type Certificate } from "@/lib/domain/kit";
import { STEP_COUNT, STEP_SKILLS, stepRange, type MySteps } from "@/lib/domain/steps";

import { Bar, PLAIN_BAR, Row, rowList } from "./level-row";

/** "2 certificates", or the one that needs attention. */
export function certificatesLine(mine: Certificate[], todayStr: string): { detail: string; badge?: string } {
  if (mine.length === 0) return { detail: "First aid, avalanche, diving and more, with a reminder before they run out" };
  const due = [...mine].sort(byExpiry).find((c) => certificateState(c, todayStr) !== "current");
  return {
    detail: mine.map(certificateName).join(", "),
    badge: due ? (certificateState(due, todayStr) === "expired" ? "One expired" : "One expires soon") : undefined,
  };
}

export function SkillsView({
  steps,
  certificates,
  todayStr,
}: {
  steps: MySteps;
  certificates: Certificate[];
  todayStr: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <span aria-hidden>🎯</span> Skills
        </h1>
        <p className="mt-1 text-sm text-zinc-500">Things that take knowledge and practice, not only fitness.</p>
      </div>
      <ul className={rowList}>
        {STEP_SKILLS.map((s) => {
          const mine = steps[s.key];
          return (
            <Row
              key={s.key}
              href={`/levels/${s.key}`}
              emoji={s.emoji}
              name={s.name}
              detail={mine ? stepRange(s, mine) : stepRange(s, 1, STEP_COUNT)}
              extra={mine ? <Bar share={mine / STEP_COUNT} color={PLAIN_BAR} /> : undefined}
            />
          );
        })}
      </ul>
      <ul className={rowList}>
        <Row href="/levels/certificates" emoji="📜" name="Certificates" {...certificatesLine(certificates, todayStr)} />
      </ul>
    </div>
  );
}
