import { useMemo, useState } from 'react';
import {
  ALL_CURRENCY_CODES,
  CITIES,
  CURRENCIES,
  LUCK_CARD_MAP,
  PERIMETER,
  getAvailableTickets,
  getPlayerLiquidSterling,
  getSouvenirCostLocal,
  localToSterling,
  sterlingToLocal,
} from '../engine';
import type { CurrencyCode, GameAction, GameState, TransportMode } from '../engine';

interface ActionPanelProps {
  preview:(city:string|null)=>void;
  state: GameState;
  dispatch: (action: GameAction) => void;
  onOpenTrade: () => void;
  onOpenReference: () => void;
}

const rollDie = () => Math.floor(Math.random() * 6) + 1;

export function ActionPanel({
  preview,
  state,
  dispatch,
  onOpenTrade,
  onOpenReference,
}: ActionPanelProps) {
  const activeId = state.turnOrder[state.activePlayerIndex];
  const player = state.players[activeId];
  const city = CITIES[player.currentCityId];
  const space = PERIMETER[player.outerTokenIndex];

  const [fromCurrency, setFromCurrency] = useState<CurrencyCode>(ALL_CURRENCY_CODES.find(c=>c!==city.currency&&player.wallet[c]>0)??ALL_CURRENCY_CODES.find(c=>c!==city.currency)!);
  const [exchangeSterling, setExchangeSterling] = useState<number>(50);
  const [casinoCurrency, setCasinoCurrency] = useState<CurrencyCode>('GBP');
  const [casinoAmount, setCasinoAmount] = useState<number>(20);
  const [penaltyCurrency, setPenaltyCurrency] = useState<CurrencyCode>(city.currency);
  const [pawnCurrency, setPawnCurrency] = useState<CurrencyCode>(city.currency);
  const [freeTicketCardId, setFreeTicketCardId] = useState<string | null>(null);

  const nonZeroCurrencies = useMemo(
    () => ALL_CURRENCY_CODES.filter((c) => player.wallet[c] > 0),
    [player.wallet]
  );

  const availableTickets = useMemo(() => {
    if (player.mode !== 'IN_CITY' || player.mustMoveOuterToken || player.pendingPenaltySterling > 0) {
      return [];
    }
    if (!space.modes) return [];
    return getAvailableTickets(player.currentCityId, space.modes);
  }, [player.mode, player.mustMoveOuterToken, player.pendingPenaltySterling, player.currentCityId, space.modes]);

  const freeTicketOptions = useMemo(() => {
    if (!freeTicketCardId) return [];
    const card = LUCK_CARD_MAP[freeTicketCardId];
    if (!card || card.effect.type !== 'FREE_TICKET') return [];
    return getAvailableTickets(player.currentCityId, card.effect.modes);
  }, [freeTicketCardId, player.currentCityId]);

  const souvenirCost = getSouvenirCostLocal(city.currency);
  const souvenirStock = state.citySouvenirStock[city.id] ?? 0;
  const canBuySouvenir =
    city.isPrincipal &&
    !city.isStartHub &&
    souvenirStock > 0 &&
    !player.boughtSouvenirThisVisit &&
    player.mode !== 'IN_TRANSIT' &&
    player.wallet[city.currency] + 1e-6 >= souvenirCost;

  const canBank = Boolean(space.canChangeMoney) && !player.mustMoveOuterToken && player.mode !== 'IN_TRANSIT';
  const canCasino =
    space.type === 'CASINO' &&
    player.hasRolledThisTurn &&
    !player.casinoUsedThisTurn &&
    player.mode !== 'IN_TRANSIT';

  const effectivePenaltyCurrency = player.pendingPenaltyCurrency ?? penaltyCurrency;
  const penaltyCostLocal =
    player.pendingPenaltySterling > 0
      ? sterlingToLocal(player.pendingPenaltySterling, effectivePenaltyCurrency)
      : 0;

  return (
    <div className="action-panel">
      {/* Active Player Header */}
      <div className="card">
        <div className="row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="player-dot" style={{ background: player.color }} />
            <h2 style={{ margin: 0 }}>{player.name}</h2>
          </div>
          <span className="pill">
            {player.mode === 'IN_TRANSIT'
              ? 'IN TRANSIT'
              : player.mode === 'RAISING_PENALTY_FUNDS'
              ? 'PENALTY DUE'
              : 'IN CITY'}
          </span>
        </div>

        <div className="status-grid">
          <div>
            <small>Location</small>
            <div>
              <strong>{city.name}</strong> ({city.currency})
            </div>
          </div>
          <div>
            <small>Perimeter Space</small>
            <div>
              <strong>#{space.index}</strong> {space.label}
            </div>
          </div>
          <div>
            <small>Souvenirs</small>
            <div>
              <strong>
                {player.souvenirs.length} / {state.requiredSouvenirsToWin}
              </strong>
              {player.pawnedSouvenirs.length > 0 && ` (+${player.pawnedSouvenirs.length} pawned)`}
            </div>
          </div>
          <div>
            <small>Total Liquid Value</small>
            <div>
              <strong>£{getPlayerLiquidSterling(player).toLocaleString()}</strong>
              {player.travellersChequesCount > 0 && ` (${player.travellersChequesCount} chq)`}
            </div>
          </div>
        </div>

        {player.activeTicket && (
          <div className="transit-banner">
            <strong>Active Ticket ({player.activeTicket.mode.toUpperCase()}):</strong>{' '}
            {CITIES[player.activeTicket.fromCityId]?.name} →{' '}
            {CITIES[player.activeTicket.toCityId]?.name} · Step{' '}
            <strong>
              {player.activeTicket.stepIndex} / {player.activeTicket.totalSteps}
            </strong>{' '}
            (Need exact <strong>{player.activeTicket.totalSteps - player.activeTicket.stepIndex}</strong> to arrive)
          </div>
        )}

        {/* Primary Turn Controls */}
        <div className="turn-buttons">
          {player.skipTurns > 0 ? (
            <button
              type="button"
              className="btn-warning"
              onClick={() => dispatch({ type: 'SKIP_TURN' })}
            >
              Miss Turn ({player.skipTurns} left)
            </button>
          ) : (
            <>
              {!player.hasRolledThisTurn && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() =>
                    dispatch({
                      type: player.mode === 'IN_TRANSIT' ? 'ROLL_TRANSIT' : 'ROLL_PERIMETER',
                      roll: rollDie(),
                    })
                  }
                >
                  ⚄ Roll Dice ({player.mode === 'IN_TRANSIT' ? 'Move on Map' : 'Move Perimeter'})
                </button>
              )}

              {player.hasRolledThisTurn && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => dispatch({ type: 'END_TURN' })}
                >
                  End Turn →
                </button>
              )}
            </>
          )}

          <button type="button" className="btn-secondary" onClick={onOpenTrade}>
            Trade
          </button>
          <button type="button" className="btn-secondary" onClick={onOpenReference}>
            Fares & Rates
          </button>
        </div>

        {state.lastDiceRoll !== null && (
          <div className="dice-readout">Last Roll: <strong>{state.lastDiceRoll}</strong></div>
        )}
      </div>

      {/* Pending Penalty Box */}
      {player.pendingPenaltySterling > 0 && (
        <div className="card card-alert">
          <h3>Penalty Due: £{player.pendingPenaltySterling}</h3>
          <p className="hint">
            {player.pendingPenaltyCurrency
              ? `Must be paid in ${player.pendingPenaltyCurrency} (${penaltyCostLocal.toLocaleString()} ${player.pendingPenaltyCurrency}).`
              : 'May be paid in any currency.'}
          </p>
          <div className="inline-controls">
            {!player.pendingPenaltyCurrency && (
              <select
                value={penaltyCurrency}
                onChange={(e) => setPenaltyCurrency(e.target.value as CurrencyCode)}
              >
                {ALL_CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c} (need {sterlingToLocal(player.pendingPenaltySterling, c).toLocaleString()})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="btn-primary"
              disabled={player.wallet[effectivePenaltyCurrency] + 1e-6 < penaltyCostLocal}
              onClick={() =>
                dispatch({ type: 'PAY_PENALTY', currency: effectivePenaltyCurrency })
              }
            >
              Pay {penaltyCostLocal.toLocaleString()} {effectivePenaltyCurrency}
            </button>
            <button
              type="button"
              className="btn-danger-ghost"
              onClick={() => {
                if (window.confirm(`Declare bankruptcy for ${player.name}?`)) {
                  dispatch({ type: 'DECLARE_BANKRUPTCY' });
                }
              }}
            >
              Declare Bankruptcy
            </button>
          </div>
        </div>
      )}

      {/* Souvenir Purchase */}
      {city.isPrincipal && !city.isStartHub && player.mode !== 'IN_TRANSIT' && (
        <div className="card">
          <div className="row-between">
            <div>
              <strong>{city.name} Souvenir</strong>
              <div className="hint">
                Cost: {souvenirCost.toLocaleString()} {city.currency} (£60) · Stock: {souvenirStock}/2
              </div>
            </div>
            <button
              type="button"
              className="btn-primary"
              disabled={!canBuySouvenir}
              onClick={() => dispatch({ type: 'BUY_SOUVENIR' })}
            >
              {player.boughtSouvenirThisVisit ? 'Bought This Visit' : 'Buy Souvenir'}
            </button>
          </div>
        </div>
      )}

      {/* Banking & Bureau de Change */}
      {canBank && (
        <div className="card">
          <h3>Bank / Bureau de Change → {city.currency}</h3>
          {player.travellersChequesCount > 0 && (
            <div style={{ marginBottom: 10 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => dispatch({ type: 'CASH_TRAVELLERS_CHEQUE' })}
              >
                Cash £200 Cheque → {sterlingToLocal(200, city.currency).toLocaleString()}{' '}
                {city.currency}
              </button>
            </div>
          )}
          <div className="inline-controls">
            <select
              value={fromCurrency}
              onChange={(e) => setFromCurrency(e.target.value as CurrencyCode)}
            >
              {ALL_CURRENCY_CODES.filter((c) => c !== city.currency).map((c) => (
                <option key={c} value={c}>
                  {c} (have {player.wallet[c].toLocaleString()} / £
                  {localToSterling(player.wallet[c], c)})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={10}
              step={10}
              value={exchangeSterling}
              onChange={(e) => setExchangeSterling(Math.max(10, Number(e.target.value) || 10))}
              style={{ width: 76 }}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={
                fromCurrency === city.currency ||
                player.wallet[fromCurrency] + 1e-6 < sterlingToLocal(exchangeSterling, fromCurrency)
              }
              onClick={() =>
                dispatch({
                  type: 'EXCHANGE_CURRENCY',
                  fromCurrency,
                  sterlingAmount: exchangeSterling,
                })
              }
            >
              Convert £{exchangeSterling} →{' '}
              {sterlingToLocal(exchangeSterling, city.currency).toLocaleString()} {city.currency}
            </button>
          </div>
        </div>
      )}

      {/* Ticket Office */}
      {availableTickets.length > 0 && (
        <div className="card">
          <h3>Ticket Office ({space.label})</h3>
          <div className="ticket-list">
            {availableTickets.map((opt) => {
              const affordable = player.wallet[city.currency] + 1e-6 >= opt.fare.local;
              return (
                <div key={`${opt.fare.to}-${opt.fare.mode}`} className="ticket-row" onPointerEnter={()=>preview(opt.fare.to)} onPointerLeave={()=>preview(null)} onFocus={()=>preview(opt.fare.to)} onBlur={()=>preview(null)}>
                  <div>
                    <strong>{CITIES[opt.fare.to]?.name ?? opt.fare.to}</strong>{' '}
                    <span className="pill">{opt.fare.mode}</span>
                    <div className="hint">
                      {opt.fare.local.toLocaleString()} {city.currency} (£{opt.fare.sterling}) ·{' '}
                      {opt.steps} steps
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!affordable}
                    onClick={() =>
                      dispatch({
                        type: 'BUY_TICKET',
                        toCityId: opt.fare.to,
                        mode: opt.fare.mode,
                      })
                    }
                  >
                    {affordable?'Buy':'Insufficient funds'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Casino */}
      {canCasino && (
        <div className="card">
          <h3>Casino (1–3 Lose · 4–6 Pays 2:1)</h3>
          <div className="inline-controls">
            <select
              value={casinoCurrency}
              onChange={(e) => setCasinoCurrency(e.target.value as CurrencyCode)}
            >
              {nonZeroCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c} (max {player.wallet[c].toLocaleString()})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={casinoAmount}
              onChange={(e) => setCasinoAmount(Math.max(1, Number(e.target.value) || 1))}
              style={{ width: 90 }}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={player.wallet[casinoCurrency] + 1e-6 < casinoAmount}
              onClick={() =>
                dispatch({
                  type: 'PLACE_CASINO_BET',
                  currency: casinoCurrency,
                  amount: casinoAmount,
                  roll: rollDie(),
                })
              }
            >
              Roll Casino Bet
            </button>
          </div>
        </div>
      )}
      {player.lastCasinoOutcome && (
        <div className="card">
          <strong>Casino Result:</strong> {player.lastCasinoOutcome}
        </div>
      )}

      {/* Held Luck Cards */}
      {player.heldLuckCardIds.length > 0 && (
        <div className="card">
          <h3>Held Luck Cards ({player.heldLuckCardIds.length})</h3>
          <div className="ticket-list">
            {player.heldLuckCardIds.map((cid, idx) => {
              const card = LUCK_CARD_MAP[cid];
              if (!card) return null;
              const isAdvance = card.effect.type === 'ADVANCE_SPACES';
              const isFreeTicket = card.effect.type === 'FREE_TICKET';
              return (
                <div key={`${cid}-${idx}`} className="ticket-row">
                  <div>
                    <strong>{card.title}</strong>
                    <div className="hint">{card.text}</div>
                  </div>
                  {isAdvance && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => dispatch({ type: 'PLAY_LUCK_ADVANCE', cardId: cid })}
                    >
                      Use
                    </button>
                  )}
                  {isFreeTicket && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={
                        player.mode !== 'IN_CITY' ||
                        player.hasRolledThisTurn ||
                        player.pendingPenaltySterling > 0
                      }
                      onClick={() =>
                        setFreeTicketCardId(freeTicketCardId === cid ? null : cid)
                      }
                    >
                      {freeTicketCardId === cid ? 'Cancel' : 'Choose Route'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {freeTicketCardId && freeTicketOptions.length > 0 && (
            <div style={{ marginTop: 10, borderTop: '1px solid #eee', paddingTop: 8 }}>
              <strong style={{ fontSize: '0.85rem' }}>Select Free Destination:</strong>
              <div className="ticket-list" style={{ marginTop: 6 }}>
                {freeTicketOptions.map((opt) => (
                  <div key={`free-${opt.fare.to}-${opt.fare.mode}`} className="ticket-row">
                    <span>
                      {CITIES[opt.fare.to]?.name} <span className="pill">{opt.fare.mode}</span> (
                      {opt.steps} steps)
                    </span>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        dispatch({
                          type: 'PLAY_LUCK_FREE_TICKET',
                          cardId: freeTicketCardId,
                          toCityId: opt.fare.to,
                          mode: opt.fare.mode as TransportMode,
                        });
                        setFreeTicketCardId(null);
                      }}
                    >
                      Board Free
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Wallet & Souvenir Pawning */}
      <div className="card">
        <h3>Wallet & Souvenirs</h3>
        <div className="wallet-chips">
          {nonZeroCurrencies.length === 0 ? (
            <span className="hint">No cash on hand</span>
          ) : (
            nonZeroCurrencies.map((c) => (
              <span key={c} className="wallet-chip">
                <strong>{c}</strong>: {player.wallet[c].toLocaleString()}
              </span>
            ))
          )}
        </div>

        {(player.souvenirs.length > 0 || player.pawnedSouvenirs.length > 0) && (
          <div style={{ marginTop: 12 }}>
            <div className="inline-controls" style={{ marginBottom: 6 }}>
              <small>Pawn/Redeem Currency:</small>
              <select
                value={pawnCurrency}
                onChange={(e) => setPawnCurrency(e.target.value as CurrencyCode)}
              >
                {ALL_CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c} ({CURRENCIES.currencies[c].name})
                  </option>
                ))}
              </select>
            </div>
            <div className="ticket-list">
              {player.souvenirs.map((cid, i) => (
                <div key={`souv-${cid}-${i}`} className="ticket-row">
                  <span>🏛️ {CITIES[cid]?.name ?? cid}</span>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      dispatch({ type: 'PAWN_SOUVENIR', cityId: cid, payoutCurrency: pawnCurrency })
                    }
                  >
                    Pawn (+£30)
                  </button>
                </div>
              ))}
              {player.pawnedSouvenirs.map((ps, i) => {
                const redeemCost = sterlingToLocal(ps.redeemSterling, pawnCurrency);
                return (
                  <div key={`pawned-${ps.cityId}-${i}`} className="ticket-row">
                    <span>🔒 {CITIES[ps.cityId]?.name ?? ps.cityId} (Pawned)</span>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={player.wallet[pawnCurrency] + 1e-6 < redeemCost}
                      onClick={() =>
                        dispatch({
                          type: 'REDEEM_SOUVENIR',
                          cityId: ps.cityId,
                          paymentCurrency: pawnCurrency,
                        })
                      }
                    >
                      Redeem (-£40)
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
