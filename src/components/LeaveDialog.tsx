import { useEffect, useRef } from 'react';

interface LeaveDialogProps {
  inDraft: boolean;
  /** Nobody else is waiting on them. */
  playsAlone: boolean;
  onStay: () => void;
  onLeave: () => void;
}

/** One tap on the small house icon used to drop people out of a running game. */
export function LeaveDialog({ inDraft, playsAlone, onStay, onLeave }: LeaveDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="nc-dialog"
      aria-labelledby="leave-dialog-title"
      onCancel={(e) => { e.preventDefault(); onStay(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onStay(); }}
    >
      <div className="nc-dialog-content">
        <div className="nc-dialog-head">
          <h2 id="leave-dialog-title" className="eb-display">{inDraft ? 'Leave this draft?' : 'Leave this game?'}</h2>
        </div>
        <p>
          {inDraft ? 'It keeps going without you. Your turns will be passed or picked for you.' : 'It keeps going without you.'}
          {playsAlone ? '' : ' The other players will see that you left.'}{' '}
          You can come back from the homepage while it's still on.
        </p>
        <div className="nc-dialog-actions mt-4">
          <button type="button" className="eb-btn-primary" autoFocus onClick={onStay}>Stay</button>
          <button type="button" className="hd-leave-btn" onClick={onLeave}>Leave</button>
        </div>
      </div>
    </dialog>
  );
}
