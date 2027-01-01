import { Lightbulb } from 'lucide-react';
import type { DraftTip } from '../utils/firstDraftTips';

export function FirstDraftTip({ tip, action = 'Skip tips', card = false }: { tip: DraftTip | null; action?: string; card?: boolean }) {
  if (!tip) return null;
  return (
    <div className={`hd-first-tip ${card ? 'hd-first-tip--card' : ''}`} role="note" aria-label="Tip for your first draft">
      <Lightbulb aria-hidden="true" />
      <p>{tip.text}</p>
      <button type="button" onClick={tip.skip}>{action}</button>
    </div>
  );
}
