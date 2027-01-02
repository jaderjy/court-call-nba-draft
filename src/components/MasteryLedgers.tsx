import { Check } from 'lucide-react';
import type { MasteryLedger, MasteryLedgerSet } from '../utils/mastery';

interface CalloutLine {
  label: string;
  ledger: MasteryLedger;
  id: string;
}

/** One quiet line per ledger, e.g. "Today's House Rule: Dead Legs · 1 of 7 left to clear". */
export function MasteryCallout({ lines, className = '', plain = false }: { lines: CalloutLine[]; className?: string; /** $15 Dynasty wording. Final 24 keeps its own until its redesign. */ plain?: boolean }) {
  return (
    <ul className={`hd-mastery-callout ${className}`} aria-label="Mastery progress">
      {lines.map(({ label, ledger, id }) => {
        const item = ledger.items.find((entry) => entry.id === id);
        if (!item) return null;
        const left = ledger.total - ledger.stamped;
        return (
          <li key={label}>
            <span>Today&apos;s {label}: <strong>{item.name}</strong></span>
            {item.stampedOn
              ? <span className="is-stamped"><Check size={12} aria-hidden="true" /> Cleared</span>
              : <span>{left === 1 ? 'the last one left to clear' : plain ? `Not cleared yet, ${left} to go` : `1 of ${left} left to clear`}</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function MasteryLedgers({ ledgers }: { ledgers: MasteryLedgerSet }) {
  const cards = [
    { title: 'House Rules', goal: 'Win Ring #1 in daily $15 Dynasty under each rule.', ledger: ledgers.houseRules },
    { title: 'Board Layouts', goal: 'Win Ring #1 in daily $15 Dynasty on each board.', ledger: ledgers.boardLayouts },
    {
      title: 'Classic Defenses',
      goal: ledgers.final24DraftActive
        ? 'Finish the daily Final 24 against each defense.'
        : `Finish daily Final 24 with a ${ledgers.strongClearWinProb}%+ win chance against each defense.`,
      ledger: ledgers.defenses,
    },
  ];
  return (
    <section className="hd-mastery" aria-labelledby="mastery-heading">
      <h2 id="mastery-heading" className="eb-display">Mastery</h2>
      <div className="hd-mastery-grid">
        {cards.map(({ title, goal, ledger }) => (
          <details key={title} className="hd-mastery-card">
            <summary>
              <span className="hd-mastery-head">
                <span className="hd-mastery-title eb-display">{title}</span>
                <span className="font-mono-num">{ledger.stamped} / {ledger.total}</span>
              </span>
              <span className="hd-mastery-bar" aria-hidden="true">
                <span style={{ width: `${(ledger.stamped / ledger.total) * 100}%` }} />
              </span>
              <span className="hd-mastery-goal">{goal}</span>
              <span className="hd-mastery-toggle" />
            </summary>
            <ul>
              {ledger.items.map((item) => (
                <li key={item.id} className={item.stampedOn ? 'is-stamped' : undefined}>
                  {item.stampedOn && <Check size={12} aria-hidden="true" />}
                  {item.name}
                  {item.stampedOn && <span className="sr-only"> (cleared {item.stampedOn})</span>}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </section>
  );
}
