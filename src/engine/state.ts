import citiesRaw from '../data/cities.json';
import {
  LUCK_CARDS,
  LUCK_CARD_MAP,
  RISK_CARDS,
  RISK_CARD_MAP,
  buildShuffledDeck,
  drawFromDeck,
  riskAppliesToMode,
} from './cards';
import {
  ALL_CURRENCY_CODES,
  CURRENCIES,
  FARES,
  cashTravellersCheque,
  convertCurrencyOfficial,
  createEmptyWallet,
  getSouvenirCostLocal,
  pawnSouvenir,
  redeemPawnedSouvenir,
  sterlingToLocal,
} from './economy';
import {
  PERIMETER,
  computePerimeterMove,
  evaluateTransitRoll,
  findRoute,
} from './movement';
import type {
  CityMetadata,
  CurrencyCode,
  GameState,
  PlayerState,
  TradeOffer,
  TransportMode,
} from './types';

export const CITIES = citiesRaw as unknown as Record<string, CityMetadata>;

const PLAYER_COLORS = ['#c93b3b', '#2b6cb0', '#2f855a', '#d69e2e', '#6b46c1', '#dd6b20'];

export function createInitialGameState(
  playerNames: string[],
  requiredSouvenirsToWin?: number
): GameState {
  if (playerNames.length < 2 || playerNames.length > 6) {
    throw new Error('Travel Go supports 2 to 6 players.');
  }

  const defaultGoal =
    CURRENCIES.suggestedSouvenirsToWin[String(playerNames.length)] ??
    (playerNames.length <= 2 ? 6 : playerNames.length <= 4 ? 4 : 3);

  const players: Record<string, PlayerState> = {};
  const turnOrder: string[] = [];

  playerNames.forEach((rawName, idx) => {
    const name = rawName.trim() || `Player ${idx + 1}`;
    const id = `player_${idx + 1}`;
    turnOrder.push(id);
    players[id] = {
      id,
      name,
      color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
      currentCityId: 'london',
      outerTokenIndex: 0,
      mustMoveOuterToken: false,
      boughtSouvenirThisVisit: false,
      hasRolledThisTurn: false,
      casinoUsedThisTurn: false,
      lastCasinoOutcome: null,
      mode: 'IN_CITY',
      activeTicket: null,
      pendingPenaltySterling: 0,
      pendingPenaltyCurrency: null,
      wallet: createEmptyWallet(CURRENCIES.startingMoneySterling),
      travellersChequesCount: 0,
      souvenirs: [],
      pawnedSouvenirs: [],
      heldLuckCardIds: [],
      skipTurns: 0,
    };
  });

  const citySouvenirStock: Record<string, number> = {};
  for (const city of Object.values(CITIES)) {
    if (city.souvenirStock > 0) {
      citySouvenirStock[city.id] = city.souvenirStock;
    }
  }

  const target = requiredSouvenirsToWin ?? defaultGoal;

  return {
    gameId: `tg_${Date.now()}`,
    turnNumber: 1,
    requiredSouvenirsToWin: target,
    turnOrder,
    activePlayerIndex: 0,
    phase: 'PERIMETER_TURN',
    lastDiceRoll: null,
    players,
    citySouvenirStock,
    decks: {
      luckDraw: buildShuffledDeck(LUCK_CARDS),
      luckDiscard: [],
      riskDraw: buildShuffledDeck(RISK_CARDS),
      riskDiscard: [],
    },
    activeCardModal: null,
    winnerId: null,
    log: [
      `Game started with ${playerNames.length} players. First back to London with ${target} souvenirs wins!`,
    ],
  };
}

export type GameAction =
  | { type: 'ROLL_PERIMETER'; roll: number }
  | { type: 'ROLL_TRANSIT'; roll: number }
  | { type: 'PLAY_LUCK_ADVANCE'; cardId: string }
  | { type: 'PLAY_LUCK_FREE_TICKET'; cardId: string; toCityId: string; mode: TransportMode }
  | { type: 'EXCHANGE_CURRENCY'; fromCurrency: CurrencyCode; sterlingAmount: number }
  | { type: 'CASH_TRAVELLERS_CHEQUE' }
  | { type: 'BUY_TICKET'; toCityId: string; mode: TransportMode }
  | { type: 'BUY_SOUVENIR' }
  | { type: 'PLACE_CASINO_BET'; currency: CurrencyCode; amount: number; roll: number }
  | { type: 'PAY_PENALTY'; currency: CurrencyCode }
  | { type: 'PAWN_SOUVENIR'; cityId: string; payoutCurrency: CurrencyCode }
  | { type: 'REDEEM_SOUVENIR'; cityId: string; paymentCurrency: CurrencyCode }
  | { type: 'EXECUTE_TRADE'; offer: TradeOffer }
  | { type: 'DISMISS_CARD_MODAL' }
  | { type: 'DECLARE_BANKRUPTCY' }
  | { type: 'SKIP_TURN' }
  | { type: 'END_TURN' };

function advanceToNextPlayer(state: GameState): GameState {
  const count = state.turnOrder.length;
  let nextIdx = state.activePlayerIndex;
  let wrapped = false;

  for (let i = 1; i <= count; i++) {
    const candidate = (state.activePlayerIndex + i) % count;
    if (candidate <= state.activePlayerIndex) wrapped = true;
    const p = state.players[state.turnOrder[candidate]];
    if (p && p.mode !== 'BANKRUPT') {
      nextIdx = candidate;
      break;
    }
  }

  const activePlayers = state.turnOrder.filter((id) => state.players[id]?.mode !== 'BANKRUPT');
  if (activePlayers.length === 1) {
    const soleSurvivor = state.players[activePlayers[0]];
    return {
      ...state,
      phase: 'GAME_OVER',
      winnerId: soleSurvivor.id,
      log: [...state.log, `${soleSurvivor.name} is the last solvent traveller and wins the game!`],
    };
  }

  const nextId = state.turnOrder[nextIdx];
  const nextPlayer = state.players[nextId];
  const resetNext: PlayerState = {
    ...nextPlayer,
    hasRolledThisTurn: false,
    casinoUsedThisTurn: false,
    lastCasinoOutcome: null,
  };

  return {
    ...state,
    turnNumber: state.turnNumber + (wrapped ? 1 : 0),
    activePlayerIndex: nextIdx,
    phase: resetNext.mode === 'IN_TRANSIT' ? 'TRANSIT_TURN' : 'PERIMETER_TURN',
    lastDiceRoll: null,
    players: { ...state.players, [nextId]: resetNext },
  };
}

function applyPerimeterLanding(
  state: GameState,
  activeId: string,
  steps: number,
  sourceLabel: string
): GameState {
  const player = state.players[activeId];
  const city = CITIES[player.currentCityId];
  const move = computePerimeterMove(player.outerTokenIndex, steps);
  const finalIndex = move.shortcutTargetIndex ?? move.newIndex;
  const landedSpace = PERIMETER[finalIndex];
  const gainedCheque = move.passedOrLandedBank || move.shortcutTargetIndex === 0;

  let nextPlayer: PlayerState = {
    ...player,
    outerTokenIndex: finalIndex,
    mustMoveOuterToken: false,
    hasRolledThisTurn: true,
    travellersChequesCount: player.travellersChequesCount + (gainedCheque ? 1 : 0),
  };

  let nextDecks = { ...state.decks };
  let nextStock = { ...state.citySouvenirStock };
  let nextModal = state.activeCardModal;
  const logEntries: string[] = [
    `${player.name} ${sourceLabel} → ${move.landedSpace.label}${
      move.shortcutTargetIndex !== null ? ` (moved to ${landedSpace.label})` : ''
    }${gainedCheque ? ' (+£200 Traveller’s Cheque)' : ''}.`,
  ];

  // Apply space effects
  if (landedSpace.type === 'QUARANTINE' || landedSpace.type === 'HOSPITAL') {
    nextPlayer = { ...nextPlayer, skipTurns: nextPlayer.skipTurns + 1 };
    logEntries.push(`${player.name} must miss 1 turn (${landedSpace.label}).`);
  } else if (landedSpace.type === 'CURRENCY_SPECULATION') {
    const bonus = sterlingToLocal(CURRENCIES.currencySpeculationBonusSterling, city.currency);
    nextPlayer = {
      ...nextPlayer,
      wallet: {
        ...nextPlayer.wallet,
        [city.currency]: Math.round((nextPlayer.wallet[city.currency] + bonus) * 100) / 100,
      },
    };
    logEntries.push(
      `${player.name} gained ${bonus.toLocaleString()} ${city.currency} from Currency Speculation!`
    );
  } else if (landedSpace.type === 'HOTEL_BILL') {
    nextPlayer = {
      ...nextPlayer,
      pendingPenaltySterling: nextPlayer.pendingPenaltySterling + CURRENCIES.hotelBillPenaltySterling,
      pendingPenaltyCurrency: city.currency,
      mode: 'RAISING_PENALTY_FUNDS',
    };
    logEntries.push(
      `${player.name} owes a £${CURRENCIES.hotelBillPenaltySterling} Hotel Bill in ${city.currency} (${sterlingToLocal(
        CURRENCIES.hotelBillPenaltySterling,
        city.currency
      ).toLocaleString()} ${city.currency}).`
    );
  } else if (landedSpace.type === 'CUSTOMS_DUTY') {
    nextPlayer = {
      ...nextPlayer,
      pendingPenaltySterling:
        nextPlayer.pendingPenaltySterling + CURRENCIES.customsDutyPenaltySterling,
      pendingPenaltyCurrency: null,
      mode: 'RAISING_PENALTY_FUNDS',
    };
    logEntries.push(
      `${player.name} owes £${CURRENCIES.customsDutyPenaltySterling} Customs Duty (payable in any currency).`
    );
  } else if (landedSpace.type === 'CUSTOMS_CONFISCATE') {
    if (nextPlayer.souvenirs.length > 0) {
      const removedCityId = nextPlayer.souvenirs[nextPlayer.souvenirs.length - 1];
      nextPlayer = {
        ...nextPlayer,
        souvenirs: nextPlayer.souvenirs.slice(0, -1),
      };
      nextStock = {
        ...nextStock,
        [removedCityId]: (nextStock[removedCityId] ?? 0) + 1,
      };
      logEntries.push(
        `Customs confiscated ${player.name}'s souvenir from ${CITIES[removedCityId]?.name ?? removedCityId}!`
      );
    } else {
      logEntries.push(`${player.name} passed Customs with no souvenirs to confiscate.`);
    }
  } else if (landedSpace.type === 'LUCK') {
    const draw = drawFromDeck(nextDecks.luckDraw, nextDecks.luckDiscard);
    nextDecks = { ...nextDecks, luckDraw: draw.nextDraw, luckDiscard: draw.nextDiscard };
    if (draw.cardId && LUCK_CARD_MAP[draw.cardId]) {
      const card = LUCK_CARD_MAP[draw.cardId];
      if (card.holdable) {
        nextPlayer = {
          ...nextPlayer,
          heldLuckCardIds: [...nextPlayer.heldLuckCardIds, card.id],
        };
        nextModal = {
          deck: 'luck',
          cardId: card.id,
          title: card.title,
          text: card.text,
          effectSummary: 'Added to your hand for future use.',
        };
        logEntries.push(`${player.name} drew Luck card: "${card.title}" (kept in hand).`);
      } else if (card.effect.type === 'RECEIVE_MONEY') {
        const gained = sterlingToLocal(card.effect.sterlingAmount, city.currency);
        nextPlayer = {
          ...nextPlayer,
          wallet: {
            ...nextPlayer.wallet,
            [city.currency]: Math.round((nextPlayer.wallet[city.currency] + gained) * 100) / 100,
          },
        };
        nextDecks = { ...nextDecks, luckDiscard: [...nextDecks.luckDiscard, card.id] };
        nextModal = {
          deck: 'luck',
          cardId: card.id,
          title: card.title,
          text: card.text,
          effectSummary: `Received ${gained.toLocaleString()} ${city.currency}.`,
        };
        logEntries.push(
          `${player.name} drew Luck card: "${card.title}" (+${gained.toLocaleString()} ${city.currency}).`
        );
      }
    }
  }

  return {
    ...state,
    lastDiceRoll: steps,
    players: { ...state.players, [activeId]: nextPlayer },
    citySouvenirStock: nextStock,
    decks: nextDecks,
    activeCardModal: nextModal,
    log: [...state.log, ...logEntries],
  };
}

function applyTransitStep(
  state: GameState,
  activeId: string,
  steps: number,
  sourceLabel: string,
  marksRolled: boolean
): GameState {
  const player = state.players[activeId];
  if (!player.activeTicket) return state;

  const ticket = player.activeTicket;
  const res = evaluateTransitRoll(state, activeId, steps);

  if (res.status === 'OVERSHOT_IGNORED') {
    const nextPlayer: PlayerState = {
      ...player,
      hasRolledThisTurn: marksRolled ? true : player.hasRolledThisTurn,
    };
    return {
      ...state,
      lastDiceRoll: steps,
      players: { ...state.players, [activeId]: nextPlayer },
      log: [
        ...state.log,
        `${player.name} ${sourceLabel} — overshot ${CITIES[ticket.toCityId]?.name ?? ticket.toCityId} (exact roll needed).`,
      ],
    };
  }

  if (res.status === 'BLOCKED_MARKER_IGNORED') {
    const nextPlayer: PlayerState = {
      ...player,
      hasRolledThisTurn: marksRolled ? true : player.hasRolledThisTurn,
    };
    return {
      ...state,
      lastDiceRoll: steps,
      players: { ...state.players, [activeId]: nextPlayer },
      log: [
        ...state.log,
        `${player.name} ${sourceLabel} — marker occupied by another traveller; move ignored.`,
      ],
    };
  }

  if (res.status === 'ARRIVED') {
    const destId = ticket.toCityId;
    const won = destId === 'london' && player.souvenirs.length >= state.requiredSouvenirsToWin;
    const nextPlayer: PlayerState = {
      ...player,
      currentCityId: destId,
      activeTicket: null,
      mode: 'IN_CITY',
      mustMoveOuterToken: true,
      boughtSouvenirThisVisit: false,
      hasRolledThisTurn: marksRolled ? true : player.hasRolledThisTurn,
    };
    return {
      ...state,
      lastDiceRoll: steps,
      phase: won ? 'GAME_OVER' : 'PERIMETER_TURN',
      winnerId: won ? activeId : null,
      players: { ...state.players, [activeId]: nextPlayer },
      log: [
        ...state.log,
        `${player.name} ${sourceLabel} and arrived in ${CITIES[destId]?.name ?? destId}${
          won ? ' — WINNER!' : '!'
        }`,
      ],
    };
  }

  // Standard move onto a route marker
  let nextPlayer: PlayerState = {
    ...player,
    hasRolledThisTurn: marksRolled ? true : player.hasRolledThisTurn,
    activeTicket: { ...ticket, stepIndex: res.newStepIndex },
  };
  let nextDecks = { ...state.decks };
  let nextModal = state.activeCardModal;
  const logEntries: string[] = [
    `${player.name} ${sourceLabel} → step ${res.newStepIndex}/${ticket.totalSteps} toward ${
      CITIES[ticket.toCityId]?.name ?? ticket.toCityId
    }.`,
  ];

  if (res.triggeredRisk) {
    const draw = drawFromDeck(nextDecks.riskDraw, nextDecks.riskDiscard);
    nextDecks = {
      ...nextDecks,
      riskDraw: draw.nextDraw,
      riskDiscard: draw.cardId ? [...draw.nextDiscard, draw.cardId] : draw.nextDiscard,
    };

    if (draw.cardId && RISK_CARD_MAP[draw.cardId]) {
      const card = RISK_CARD_MAP[draw.cardId];
      if (!riskAppliesToMode(card, ticket.mode)) {
        nextModal = {
          deck: 'risk',
          cardId: card.id,
          title: 'No change of route',
          text: `Skipped card: ${card.title}. Your ticket to ${CITIES[ticket.toCityId].name} remains valid.`,
          effectSummary: `Stay on step ${res.newStepIndex} of ${ticket.totalSteps}.`,
          ignoredReason: `Does not apply to ${ticket.mode.toUpperCase()} travel.`,
        };
        logEntries.push(`RISK card "${card.title}" ignored (does not apply to ${ticket.mode}).`);
      } else {
        let effectSummary = '';
        if (card.effect.type === 'RETURN_TO_ORIGIN') {
          if (card.effect.keepTicket) {
            nextPlayer = {
              ...nextPlayer,
              activeTicket: { ...ticket, stepIndex: 0 },
            };
            effectSummary = `Returned to ${CITIES[ticket.fromCityId]?.name ?? ticket.fromCityId} (ticket kept).`;
          } else {
            nextPlayer = {
              ...nextPlayer,
              currentCityId: ticket.fromCityId,
              activeTicket: null,
              mode: 'IN_CITY',
              mustMoveOuterToken: true,
            };
            effectSummary = `Returned to ${CITIES[ticket.fromCityId]?.name ?? ticket.fromCityId} and surrendered ticket.`;
          }
        } else if (card.effect.type === 'DIVERT_TO_CITY') {
          const targetId = card.effect.targetCityId;
          effectSummary = `Proceed to ${CITIES[targetId].name} and surrender your ticket.`;
        } else if (card.effect.type === 'MISS_TURNS') {
          nextPlayer = {
            ...nextPlayer,
            skipTurns: nextPlayer.skipTurns + card.effect.turns,
          };
          effectSummary = `Miss ${card.effect.turns} turn(s).`;
        } else if (card.effect.type === 'PAY_PENALTY') {
          const cityCurrency = CITIES[nextPlayer.currentCityId].currency;
          nextPlayer = {
            ...nextPlayer,
            pendingPenaltySterling: nextPlayer.pendingPenaltySterling + card.effect.sterlingAmount,
            pendingPenaltyCurrency: card.effect.localCurrency ? cityCurrency : null,
          };
          effectSummary = `Pay £${card.effect.sterlingAmount} penalty${
            card.effect.localCurrency ? ` in ${cityCurrency}` : ' in any currency'
          }.`;
        }

        nextModal = {
          deck: 'risk',
          cardId: card.id,
          title: card.title,
          text: card.text,
          effectSummary,
          markerTicket: card.effect.type === 'DIVERT_TO_CITY' || card.effect.type === 'RETURN_TO_ORIGIN'
            ? { ...ticket, stepIndex: res.newStepIndex } : undefined,
        };
        logEntries.push(`RISK card "${card.title}": ${effectSummary}`);
      }
    }
  }

  return {
    ...state,
    lastDiceRoll: steps,
    phase: nextPlayer.mode === 'IN_TRANSIT' ? 'TRANSIT_TURN' : 'PERIMETER_TURN',
    players: { ...state.players, [activeId]: nextPlayer },
    decks: nextDecks,
    activeCardModal: nextModal,
    log: [...state.log, ...logEntries],
  };
}

export function applyAction(state: GameState, action: GameAction): GameState {
  if (action.type === 'DISMISS_CARD_MODAL') {
    const modal = state.activeCardModal;
    const effect = modal?.deck === 'risk' ? RISK_CARD_MAP[modal.cardId]?.effect : undefined;
    if (modal && !modal.ignoredReason && effect?.type === 'DIVERT_TO_CITY') {
      const id = state.turnOrder[state.activePlayerIndex];
      const traveller = state.players[id];
      const city = CITIES[effect.targetCityId];
      const arrived: PlayerState = {
        ...traveller, currentCityId: city.id, activeTicket: null, mode: 'IN_CITY',
        mustMoveOuterToken: true, boughtSouvenirThisVisit: false,
      };
      return {
        ...state, activeCardModal: null, phase: 'PERIMETER_TURN',
        players: { ...state.players, [id]: arrived },
        log: [...state.log, `${traveller.name} arrived in ${city.name} (${city.currency}). Ticket surrendered.`],
      };
    }
    return { ...state, activeCardModal: null };
  }

  if (state.activeCardModal || state.phase === 'GAME_OVER') return state;

  const activeId = state.turnOrder[state.activePlayerIndex];
  const player = state.players[activeId];
  if (!player) return state;

  switch (action.type) {
    case 'SKIP_TURN': {
      if (player.skipTurns <= 0) return state;
      const updated: PlayerState = { ...player, skipTurns: player.skipTurns - 1 };
      return advanceToNextPlayer({
        ...state,
        players: { ...state.players, [activeId]: updated },
        log: [...state.log, `${player.name} missed their turn (${updated.skipTurns} remaining).`],
      });
    }

    case 'ROLL_PERIMETER': {
      if (player.hasRolledThisTurn || player.mode === 'IN_TRANSIT') return state;
      return applyPerimeterLanding(state, activeId, action.roll, `rolled ${action.roll}`);
    }

    case 'ROLL_TRANSIT': {
      if (player.hasRolledThisTurn || player.mode !== 'IN_TRANSIT') return state;
      return applyTransitStep(state, activeId, action.roll, `rolled ${action.roll}`, true);
    }

    case 'PLAY_LUCK_ADVANCE': {
      const idx = player.heldLuckCardIds.indexOf(action.cardId);
      const card = LUCK_CARD_MAP[action.cardId];
      if (idx === -1 || !card || card.effect.type !== 'ADVANCE_SPACES') return state;

      const nextHeld = [...player.heldLuckCardIds];
      nextHeld.splice(idx, 1);
      const strippedState: GameState = {
        ...state,
        players: { ...state.players, [activeId]: { ...player, heldLuckCardIds: nextHeld } },
        decks: { ...state.decks, luckDiscard: [...state.decks.luckDiscard, card.id] },
      };

      if (player.mode === 'IN_TRANSIT') {
        return applyTransitStep(
          strippedState,
          activeId,
          card.effect.spaces,
          `played "${card.title}" (+${card.effect.spaces})`,
          false
        );
      }
      return applyPerimeterLanding(
        strippedState,
        activeId,
        card.effect.spaces,
        `played "${card.title}" (+${card.effect.spaces})`
      );
    }

    case 'PLAY_LUCK_FREE_TICKET': {
      if (player.mode !== 'IN_CITY' || player.hasRolledThisTurn || player.pendingPenaltySterling > 0) {
        return state;
      }
      const idx = player.heldLuckCardIds.indexOf(action.cardId);
      const card = LUCK_CARD_MAP[action.cardId];
      if (idx === -1 || !card || card.effect.type !== 'FREE_TICKET') return state;
      if (!card.effect.modes.includes(action.mode)) return state;

      const cityFares = FARES[player.currentCityId];
      const fare = cityFares?.routes.find(
        (r) => r.to === action.toCityId && r.mode === action.mode
      );
      if (!fare) return state;

      const routeMatch = findRoute(player.currentCityId, action.toCityId, action.mode);
      const nextHeld = [...player.heldLuckCardIds];
      nextHeld.splice(idx, 1);

      const updated: PlayerState = {
        ...player,
        heldLuckCardIds: nextHeld,
        mode: 'IN_TRANSIT',
        activeTicket: {
          routeId: routeMatch ? routeMatch.route.id : `${player.currentCityId}__${action.toCityId}__${action.mode}`,
          fromCityId: player.currentCityId,
          toCityId: action.toCityId,
          mode: action.mode,
          fareSterling: 0,
          fareLocal: 0,
          currencyPaid: CITIES[player.currentCityId].currency,
          stepIndex: 0,
          totalSteps: routeMatch ? routeMatch.route.steps : 4,
        },
      };

      return advanceToNextPlayer({
        ...state,
        players: { ...state.players, [activeId]: updated },
        decks: { ...state.decks, luckDiscard: [...state.decks.luckDiscard, card.id] },
        log: [
          ...state.log,
          `${player.name} used "${card.title}" for a FREE ${action.mode.toUpperCase()} ticket to ${
            CITIES[action.toCityId]?.name ?? action.toCityId
          } (departs next turn).`,
        ],
      });
    }

    case 'EXCHANGE_CURRENCY': {
      const space = PERIMETER[player.outerTokenIndex];
      if (!space.canChangeMoney || player.mustMoveOuterToken) return state;
      const localCurrency = CITIES[player.currentCityId].currency;
      try {
        const updated = convertCurrencyOfficial(
          player,
          action.fromCurrency,
          localCurrency,
          localCurrency,
          action.sterlingAmount
        );
        const gained = sterlingToLocal(action.sterlingAmount, localCurrency);
        return {
          ...state,
          players: { ...state.players, [activeId]: updated },
          log: [
            ...state.log,
            `${player.name} exchanged £${action.sterlingAmount} worth of ${action.fromCurrency} → ${gained.toLocaleString()} ${localCurrency}.`,
          ],
        };
      } catch {
        return state;
      }
    }

    case 'CASH_TRAVELLERS_CHEQUE': {
      const space = PERIMETER[player.outerTokenIndex];
      if (!space.canChangeMoney || player.mustMoveOuterToken) return state;
      const localCurrency = CITIES[player.currentCityId].currency;
      try {
        const updated = cashTravellersCheque(player, localCurrency);
        const gained = sterlingToLocal(CURRENCIES.travellersChequeValueSterling, localCurrency);
        return {
          ...state,
          players: { ...state.players, [activeId]: updated },
          log: [
            ...state.log,
            `${player.name} cashed a £200 Traveller’s Cheque → ${gained.toLocaleString()} ${localCurrency}.`,
          ],
        };
      } catch {
        return state;
      }
    }

    case 'BUY_TICKET': {
      if (player.mode !== 'IN_CITY' || player.mustMoveOuterToken || player.pendingPenaltySterling > 0) {
        return state;
      }
      const space = PERIMETER[player.outerTokenIndex];
      if (!space.modes || !space.modes.includes(action.mode)) return state;

      const city = CITIES[player.currentCityId];
      const cityFares = FARES[player.currentCityId];
      const fare = cityFares?.routes.find(
        (r) => r.to === action.toCityId && r.mode === action.mode
      );
      if (!fare) return state;
      if (player.wallet[city.currency] + 1e-6 < fare.local) return state;

      const routeMatch = findRoute(player.currentCityId, action.toCityId, action.mode);
      const updated: PlayerState = {
        ...player,
        mode: 'IN_TRANSIT',
        wallet: {
          ...player.wallet,
          [city.currency]: Math.max(
            0,
            Math.round((player.wallet[city.currency] - fare.local) * 100) / 100
          ),
        },
        activeTicket: {
          routeId: routeMatch ? routeMatch.route.id : `${player.currentCityId}__${action.toCityId}__${action.mode}`,
          fromCityId: player.currentCityId,
          toCityId: action.toCityId,
          mode: action.mode,
          fareSterling: fare.sterling,
          fareLocal: fare.local,
          currencyPaid: city.currency,
          stepIndex: 0,
          totalSteps: routeMatch ? routeMatch.route.steps : 4,
        },
      };

      return advanceToNextPlayer({
        ...state,
        players: { ...state.players, [activeId]: updated },
        log: [
          ...state.log,
          `${player.name} bought a ${action.mode.toUpperCase()} ticket to ${
            CITIES[action.toCityId]?.name ?? action.toCityId
          } for ${fare.local.toLocaleString()} ${city.currency} (departs next turn).`,
        ],
      });
    }

    case 'BUY_SOUVENIR': {
      const city = CITIES[player.currentCityId];
      const stock = state.citySouvenirStock[city.id] ?? 0;
      if (!city.isPrincipal || city.isStartHub || stock <= 0 || player.boughtSouvenirThisVisit) {
        return state;
      }
      const cost = getSouvenirCostLocal(city.currency);
      if (player.wallet[city.currency] + 1e-6 < cost) return state;

      const updated: PlayerState = {
        ...player,
        boughtSouvenirThisVisit: true,
        souvenirs: [...player.souvenirs, city.id],
        wallet: {
          ...player.wallet,
          [city.currency]: Math.max(0, Math.round((player.wallet[city.currency] - cost) * 100) / 100),
        },
      };

      return {
        ...state,
        players: { ...state.players, [activeId]: updated },
        citySouvenirStock: { ...state.citySouvenirStock, [city.id]: stock - 1 },
        log: [
          ...state.log,
          `${player.name} purchased a souvenir in ${city.name} for ${cost.toLocaleString()} ${city.currency} (${updated.souvenirs.length}/${state.requiredSouvenirsToWin}).`,
        ],
      };
    }

    case 'PLACE_CASINO_BET': {
      const space = PERIMETER[player.outerTokenIndex];
      if (space.type !== 'CASINO' || player.casinoUsedThisTurn || !player.hasRolledThisTurn) {
        return state;
      }
      if (action.amount <= 0 || player.wallet[action.currency] + 1e-6 < action.amount) {
        return state;
      }
      const won = action.roll >= 4;
      const delta = won ? action.amount * 2 : -action.amount;
      const outcome = won
        ? `Rolled ${action.roll} — WON ${ (action.amount * 2).toLocaleString() } ${action.currency} (2:1)!`
        : `Rolled ${action.roll} — Lost ${action.amount.toLocaleString()} ${action.currency} to the Bank.`;

      const updated: PlayerState = {
        ...player,
        casinoUsedThisTurn: true,
        lastCasinoOutcome: outcome,
        wallet: {
          ...player.wallet,
          [action.currency]: Math.max(
            0,
            Math.round((player.wallet[action.currency] + delta) * 100) / 100
          ),
        },
      };

      return {
        ...state,
        players: { ...state.players, [activeId]: updated },
        log: [...state.log, `${player.name} gambled at the Casino: ${outcome}`],
      };
    }

    case 'PAY_PENALTY': {
      if (player.pendingPenaltySterling <= 0) return state;
      const requiredCurrency = player.pendingPenaltyCurrency ?? action.currency;
      if (player.pendingPenaltyCurrency && action.currency !== player.pendingPenaltyCurrency) {
        return state;
      }
      const cost = sterlingToLocal(player.pendingPenaltySterling, requiredCurrency);
      if (player.wallet[requiredCurrency] + 1e-6 < cost) return state;

      const updated: PlayerState = {
        ...player,
        pendingPenaltySterling: 0,
        pendingPenaltyCurrency: null,
        mode: player.activeTicket ? 'IN_TRANSIT' : 'IN_CITY',
        wallet: {
          ...player.wallet,
          [requiredCurrency]: Math.max(
            0,
            Math.round((player.wallet[requiredCurrency] - cost) * 100) / 100
          ),
        },
      };

      return {
        ...state,
        players: { ...state.players, [activeId]: updated },
        log: [
          ...state.log,
          `${player.name} paid penalty of ${cost.toLocaleString()} ${requiredCurrency} to the Bank.`,
        ],
      };
    }

    case 'PAWN_SOUVENIR': {
      try {
        const updated = pawnSouvenir(player, action.cityId, action.payoutCurrency);
        const payout = sterlingToLocal(CURRENCIES.pawnValueSterling, action.payoutCurrency);
        return {
          ...state,
          players: { ...state.players, [activeId]: updated },
          log: [
            ...state.log,
            `${player.name} pawned ${CITIES[action.cityId]?.name ?? action.cityId} souvenir to the Bank for ${payout.toLocaleString()} ${action.payoutCurrency}.`,
          ],
        };
      } catch {
        return state;
      }
    }

    case 'REDEEM_SOUVENIR': {
      try {
        const updated = redeemPawnedSouvenir(player, action.cityId, action.paymentCurrency);
        const cost = sterlingToLocal(CURRENCIES.pawnRedeemSterling, action.paymentCurrency);
        return {
          ...state,
          players: { ...state.players, [activeId]: updated },
          log: [
            ...state.log,
            `${player.name} redeemed ${CITIES[action.cityId]?.name ?? action.cityId} souvenir for ${cost.toLocaleString()} ${action.paymentCurrency}.`,
          ],
        };
      } catch {
        return state;
      }
    }

    case 'EXECUTE_TRADE': {
      const { offer } = action;
      const fromP = state.players[offer.fromPlayerId];
      const toP = state.players[offer.toPlayerId];
      if (!fromP || !toP || fromP.id === toP.id) return state;

      // Validate currency balances
      for (const code of ALL_CURRENCY_CODES) {
        const give = offer.offerCurrency[code] ?? 0;
        const take = offer.requestCurrency[code] ?? 0;
        if (give < 0 || take < 0) return state;
        if (fromP.wallet[code] + 1e-6 < give) return state;
        if (toP.wallet[code] + 1e-6 < take) return state;
      }

      const nextFromWallet = { ...fromP.wallet };
      const nextToWallet = { ...toP.wallet };
      for (const code of ALL_CURRENCY_CODES) {
        const give = offer.offerCurrency[code] ?? 0;
        const take = offer.requestCurrency[code] ?? 0;
        nextFromWallet[code] = Math.max(0, Math.round((nextFromWallet[code] - give + take) * 100) / 100);
        nextToWallet[code] = Math.max(0, Math.round((nextToWallet[code] - take + give) * 100) / 100);
      }

      const removeItems = (arr: string[], toRemove: string[]): string[] | null => {
        const copy = [...arr];
        for (const item of toRemove) {
          const i = copy.indexOf(item);
          if (i === -1) return null;
          copy.splice(i, 1);
        }
        return copy;
      };

      const fromRemSouv = removeItems(fromP.souvenirs, offer.offerSouvenirs);
      const toRemSouv = removeItems(toP.souvenirs, offer.requestSouvenirs);
      const fromRemLuck = removeItems(fromP.heldLuckCardIds, offer.offerLuckCardIds);
      const toRemLuck = removeItems(toP.heldLuckCardIds, offer.requestLuckCardIds);
      if (!fromRemSouv || !toRemSouv || !fromRemLuck || !toRemLuck) return state;

      const updatedFrom: PlayerState = {
        ...fromP,
        wallet: nextFromWallet,
        souvenirs: [...fromRemSouv, ...offer.requestSouvenirs],
        heldLuckCardIds: [...fromRemLuck, ...offer.requestLuckCardIds],
      };
      const updatedTo: PlayerState = {
        ...toP,
        wallet: nextToWallet,
        souvenirs: [...toRemSouv, ...offer.offerSouvenirs],
        heldLuckCardIds: [...toRemLuck, ...offer.offerLuckCardIds],
      };

      return {
        ...state,
        players: {
          ...state.players,
          [fromP.id]: updatedFrom,
          [toP.id]: updatedTo,
        },
        log: [...state.log, `${fromP.name} completed a private trade with ${toP.name}.`],
      };
    }

    case 'DECLARE_BANKRUPTCY': {
      const nextStock = { ...state.citySouvenirStock };
      for (const cid of player.souvenirs) {
        nextStock[cid] = (nextStock[cid] ?? 0) + 1;
      }
      for (const ps of player.pawnedSouvenirs) {
        nextStock[ps.cityId] = (nextStock[ps.cityId] ?? 0) + 1;
      }
      const nextDecks = {
        ...state.decks,
        luckDiscard: [...state.decks.luckDiscard, ...player.heldLuckCardIds],
      };
      const bankruptPlayer: PlayerState = {
        ...player,
        mode: 'BANKRUPT',
        activeTicket: null,
        pendingPenaltySterling: 0,
        pendingPenaltyCurrency: null,
        wallet: createEmptyWallet(0),
        travellersChequesCount: 0,
        souvenirs: [],
        pawnedSouvenirs: [],
        heldLuckCardIds: [],
      };
      return advanceToNextPlayer({
        ...state,
        players: { ...state.players, [activeId]: bankruptPlayer },
        citySouvenirStock: nextStock,
        decks: nextDecks,
        log: [
          ...state.log,
          `${player.name} declared BANKRUPTCY! All money and souvenirs returned to the Bank/cities.`,
        ],
      });
    }

    case 'END_TURN': {
      return advanceToNextPlayer(state);
    }
  }
}
