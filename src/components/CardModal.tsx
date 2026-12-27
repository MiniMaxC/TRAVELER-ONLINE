import type { PendingCardModal } from '../engine';

interface CardModalProps {
  modal: PendingCardModal;
  onDismiss: () => void;
}

export function CardModal({ modal, onDismiss }: CardModalProps) {
  return (
    <div className="modal-backdrop">
      <div className={`card modal-card ${modal.deck === 'risk' ? 'modal-risk' : 'modal-luck'}`}>
        <span className="pill">{modal.deck === 'risk' ? 'RISK CARD' : 'LUCK CARD'}</span>
        <h2 style={{ marginTop: 8 }}>{modal.title}</h2>
        <p>{modal.text}</p>
        {modal.ignoredReason && (
          <p className="hint">
            <strong>Ignored:</strong> {modal.ignoredReason}
          </p>
        )}
        <p>
          <strong>Outcome:</strong> {modal.effectSummary}
        </p>
        <button type="button" className="btn-primary" onClick={onDismiss}>
          {modal.markerTicket ? 'Show arrival on map →' : 'Continue'}
        </button>
      </div>
    </div>
  );
}
