import { useState } from 'react';
import { ALL_CURRENCY_CODES, CITIES, LUCK_CARD_MAP } from '../engine';
import type { CurrencyCode, GameState, TradeOffer } from '../engine';

interface TradeModalProps {
  state: GameState;
  onClose: () => void;
  onExecuteTrade: (offer: TradeOffer) => void;
}

export function TradeModal({ state, onClose, onExecuteTrade }: TradeModalProps) {
  const activeId = state.turnOrder[state.activePlayerIndex];
  const fromPlayer = state.players[activeId];
  const otherPlayers = Object.values(state.players).filter(
    (p) => p.id !== activeId && p.mode !== 'BANKRUPT'
  );

  const [targetId, setTargetId] = useState<string>(otherPlayers[0]?.id ?? '');
  const [giveCurrency, setGiveCurrency] = useState<CurrencyCode>('GBP');
  const [giveAmount, setGiveAmount] = useState<number>(0);
  const [getCurrency, setGetCurrency] = useState<CurrencyCode>('GBP');
  const [getAmount, setGetAmount] = useState<number>(0);
  const [giveSouvenir, setGiveSouvenir] = useState<string>('');
  const [getSouvenir, setGetSouvenir] = useState<string>('');
  const [giveLuck, setGiveLuck] = useState<string>('');
  const [getLuck, setGetLuck] = useState<string>('');

  const toPlayer = state.players[targetId];
  if (!toPlayer) return null;

  const handleSubmit = () => {
    const offer: TradeOffer = {
      fromPlayerId: fromPlayer.id,
      toPlayerId: toPlayer.id,
      offerCurrency: giveAmount > 0 ? { [giveCurrency]: giveAmount } : {},
      requestCurrency: getAmount > 0 ? { [getCurrency]: getAmount } : {},
      offerSouvenirs: giveSouvenir ? [giveSouvenir] : [],
      requestSouvenirs: getSouvenir ? [getSouvenir] : [],
      offerLuckCardIds: giveLuck ? [giveLuck] : [],
      requestLuckCardIds: getLuck ? [getLuck] : [],
    };
    onExecuteTrade(offer);
    onClose();
  };

  return (
    <div className="modal-backdrop">
      <div className="card modal-card modal-wide">
        <div className="row-between">
          <h2 style={{ margin: 0 }}>Private Deal Between Players</h2>
          <button type="button" className="btn-danger-ghost" onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="hint">
          Per the rulebook, players may negotiate currencies, souvenirs, or Luck cards at any agreed
          rate.
        </p>

        <div style={{ marginBottom: 12 }}>
          <label>
            <strong>Trade Partner: </strong>
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              {otherPlayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid">
          <div className="trade-col">
            <h3>{fromPlayer.name} Gives</h3>
            <div className="inline-controls">
              <select
                value={giveCurrency}
                onChange={(e) => setGiveCurrency(e.target.value as CurrencyCode)}
              >
                {ALL_CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c} (max {fromPlayer.wallet[c].toLocaleString()})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={fromPlayer.wallet[giveCurrency]}
                value={giveAmount}
                onChange={(e) => setGiveAmount(Math.max(0, Number(e.target.value) || 0))}
                style={{ width: 90 }}
              />
            </div>

            {fromPlayer.souvenirs.length > 0 && (
              <select
                value={giveSouvenir}
                onChange={(e) => setGiveSouvenir(e.target.value)}
                style={{ marginTop: 8, width: '100%' }}
              >
                <option value="">No souvenir offered</option>
                {fromPlayer.souvenirs.map((cid, i) => (
                  <option key={`${cid}-${i}`} value={cid}>
                    Souvenir: {CITIES[cid]?.name ?? cid}
                  </option>
                ))}
              </select>
            )}

            {fromPlayer.heldLuckCardIds.length > 0 && (
              <select
                value={giveLuck}
                onChange={(e) => setGiveLuck(e.target.value)}
                style={{ marginTop: 8, width: '100%' }}
              >
                <option value="">No Luck card offered</option>
                {fromPlayer.heldLuckCardIds.map((id, i) => (
                  <option key={`${id}-${i}`} value={id}>
                    Luck: {LUCK_CARD_MAP[id]?.title ?? id}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="trade-col">
            <h3>{toPlayer.name} Gives</h3>
            <div className="inline-controls">
              <select
                value={getCurrency}
                onChange={(e) => setGetCurrency(e.target.value as CurrencyCode)}
              >
                {ALL_CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c} (max {toPlayer.wallet[c].toLocaleString()})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={toPlayer.wallet[getCurrency]}
                value={getAmount}
                onChange={(e) => setGetAmount(Math.max(0, Number(e.target.value) || 0))}
                style={{ width: 90 }}
              />
            </div>

            {toPlayer.souvenirs.length > 0 && (
              <select
                value={getSouvenir}
                onChange={(e) => setGetSouvenir(e.target.value)}
                style={{ marginTop: 8, width: '100%' }}
              >
                <option value="">No souvenir requested</option>
                {toPlayer.souvenirs.map((cid, i) => (
                  <option key={`${cid}-${i}`} value={cid}>
                    Souvenir: {CITIES[cid]?.name ?? cid}
                  </option>
                ))}
              </select>
            )}

            {toPlayer.heldLuckCardIds.length > 0 && (
              <select
                value={getLuck}
                onChange={(e) => setGetLuck(e.target.value)}
                style={{ marginTop: 8, width: '100%' }}
              >
                <option value="">No Luck card requested</option>
                {toPlayer.heldLuckCardIds.map((id, i) => (
                  <option key={`${id}-${i}`} value={id}>
                    Luck: {LUCK_CARD_MAP[id]?.title ?? id}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="row-between" style={{ marginTop: 16 }}>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleSubmit}>
            Confirm Agreed Trade
          </button>
        </div>
      </div>
    </div>
  );
}
