export type CurrencyCode =
  | 'GBP'
  | 'USD'
  | 'RUB'
  | 'FRF'
  | 'DEM'
  | 'INR'
  | 'HKD'
  | 'ARS'
  | 'EGP'
  | 'ITL'
  | 'JPY';

export type TransportMode = 'air' | 'sea' | 'rail' | 'road' | 'rail_sea';

export type MarkerType = 'W' | 'R';

export interface CurrencyDefinition {
  name: string;
  ratePerSterling: number;
  boardColor: string;
}

export interface CurrenciesConfig {
  baseCurrency: 'GBP';
  souvenirCostSterling: number;
  souvenirsPerPrincipalCity: number;
  pawnValueSterling: number;
  pawnCommissionSterling: number;
  pawnRedeemSterling: number;
  startingMoneySterling: number;
  travellersChequeValueSterling: number;
  hotelBillPenaltySterling: number;
  customsDutyPenaltySterling: number;
  currencySpeculationBonusSterling: number;
  suggestedSouvenirsToWin: Record<string, number>;
  currencies: Record<CurrencyCode, CurrencyDefinition>;
}

export type PerimeterSpaceType =
  | 'BANK'
  | 'CURRENCY_SPECULATION'
  | 'TICKET_OFFICE'
  | 'LUCK'
  | 'BUREAU_DE_CHANGE'
  | 'BRITISH_CONSULATE'
  | 'QUARANTINE'
  | 'THOMAS_COOK'
  | 'CASINO'
  | 'CUSTOMS_DUTY'
  | 'SHORTCUT'
  | 'HOSPITAL'
  | 'HOTEL_BILL'
  | 'PAPERS_NOT_IN_ORDER'
  | 'CUSTOMS_CONFISCATE';

export interface PerimeterSpace {
  index: number;
  type: PerimeterSpaceType;
  label: string;
  canChangeMoney?: boolean;
  modes?: TransportMode[];
  onPassOrLand?: string;
  effect?: string;
  targetIndex?: number;
  rules?: string;
}

export interface CityMetadata {
  id: string;
  name: string;
  currency: CurrencyCode;
  isPrincipal: boolean;
  isStartHub: boolean;
  isFirstJourneyTarget: boolean;
  souvenirStock: number;
  x: number;
  y: number;
}

export interface FareEntry {
  to: string;
  mode: TransportMode;
  sterling: number;
  local: number;
}

export interface CityFares {
  name: string;
  currency: CurrencyCode;
  routes: FareEntry[];
}

export interface SharedPrefixInfo {
  groupId: string;
  sharedMarkersFromOrigin: number;
}

export interface RouteSegment {
  id: string;
  from: string;
  to: string;
  mode: TransportMode;
  bidirectional: boolean;
  markers: MarkerType[];
  steps: number;
  verified: boolean;
  via?: string[];
  sharedPrefix?: SharedPrefixInfo;
  note?: string;
}

export type LuckEffect =
  | { type: 'ADVANCE_SPACES'; spaces: number }
  | { type: 'FREE_TICKET'; modes: TransportMode[] }
  | { type: 'RECEIVE_MONEY'; sterlingAmount: number };

export interface LuckCard {
  id: string;
  title: string;
  text: string;
  quantity: number;
  holdable: boolean;
  usableIn: Array<'perimeter' | 'transit' | 'city'>;
  effect: LuckEffect;
}

export type RiskEffect =
  | { type: 'RETURN_TO_ORIGIN'; keepTicket: boolean }
  | { type: 'DIVERT_TO_CITY'; targetCityId: string; surrenderTicket: boolean }
  | { type: 'PAY_PENALTY'; sterlingAmount: number; localCurrency: boolean }
  | { type: 'MISS_TURNS'; turns: number };

export interface RiskCard {
  id: string;
  title: string;
  text: string;
  quantity: number;
  applicableModes: TransportMode[];
  effect: RiskEffect;
}

export interface ActiveTicket {
  routeId: string;
  fromCityId: string;
  toCityId: string;
  mode: TransportMode;
  fareSterling: number;
  fareLocal: number;
  currencyPaid: CurrencyCode;
  /** Number of steps progressed from fromCityId along the route (0 = at origin city). */
  stepIndex: number;
  totalSteps: number;
}

export interface PawnedSouvenir {
  cityId: string;
  pawnedForSterling: number;
  redeemSterling: number;
}

export type PlayerMode = 'IN_CITY' | 'IN_TRANSIT' | 'RAISING_PENALTY_FUNDS' | 'BANKRUPT';

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  currentCityId: string;
  /** Outer token position on the 32-space perimeter board (0..31). */
  outerTokenIndex: number;
  /** Must roll and move outer token off resting space before using space actions after city arrival. */
  mustMoveOuterToken: boolean;
  boughtSouvenirThisVisit: boolean;
  hasRolledThisTurn: boolean;
  casinoUsedThisTurn: boolean;
  lastCasinoOutcome: string | null;
  mode: PlayerMode;
  activeTicket: ActiveTicket | null;
  pendingPenaltySterling: number;
  /** Non-null if penalty must be paid in a specific local currency (e.g. Hotel Bill); null = any currency. */
  pendingPenaltyCurrency: CurrencyCode | null;
  wallet: Record<CurrencyCode, number>;
  /** Unexchanged Bank of Go £200 Traveller's Cheques. */
  travellersChequesCount: number;
  souvenirs: string[];
  pawnedSouvenirs: PawnedSouvenir[];
  heldLuckCardIds: string[];
  skipTurns: number;
}

export interface PendingCardModal {
  deck: 'luck' | 'risk';
  cardId: string;
  title: string;
  text: string;
  effectSummary: string;
  ignoredReason?: string;
  /** Display the risk marker until the traveller acknowledges the new destination. */
  markerTicket?: ActiveTicket;
}

export interface TradeOffer {
  fromPlayerId: string;
  toPlayerId: string;
  offerCurrency: Partial<Record<CurrencyCode, number>>;
  requestCurrency: Partial<Record<CurrencyCode, number>>;
  offerSouvenirs: string[];
  requestSouvenirs: string[];
  offerLuckCardIds: string[];
  requestLuckCardIds: string[];
}

export type GamePhase =
  | 'PERIMETER_TURN'
  | 'TRANSIT_TURN'
  | 'GAME_OVER';

export interface GameState {
  gameId: string;
  turnNumber: number;
  requiredSouvenirsToWin: number;
  turnOrder: string[];
  activePlayerIndex: number;
  phase: GamePhase;
  lastDiceRoll: number | null;
  players: Record<string, PlayerState>;
  /** Remaining souvenir cards at each principal city (max 2 each). */
  citySouvenirStock: Record<string, number>;
  decks: {
    luckDraw: string[];
    luckDiscard: string[];
    riskDraw: string[];
    riskDiscard: string[];
  };
  activeCardModal: PendingCardModal | null;
  winnerId: string | null;
  log: string[];
}
