import currenciesRaw from '../data/currencies.json';
import faresRaw from '../data/fares.json';
import type { CurrenciesConfig, CurrencyCode, CityFares, PlayerState } from './types';

export const CURRENCIES = currenciesRaw as unknown as CurrenciesConfig;
export const FARES = faresRaw as unknown as Record<string, CityFares>;

export const ALL_CURRENCY_CODES: CurrencyCode[] = [
  'GBP', 'USD', 'RUB', 'FRF', 'DEM', 'INR', 'HKD', 'ARS', 'EGP', 'ITL', 'JPY',
];

export function createEmptyWallet(startingSterling = 0): Record<CurrencyCode, number> {
  return {
    GBP: startingSterling,
    USD: 0,
    RUB: 0,
    FRF: 0,
    DEM: 0,
    INR: 0,
    HKD: 0,
    ARS: 0,
    EGP: 0,
    ITL: 0,
    JPY: 0,
  };
}

/** Converts a Sterling value to the exact official chart amount in `currency`. */
export function sterlingToLocal(sterlingAmount: number, currency: CurrencyCode): number {
  const rate = CURRENCIES.currencies[currency].ratePerSterling;
  return Math.round(sterlingAmount * rate * 100) / 100;
}

/** Converts an official local amount back to its Sterling equivalent. */
export function localToSterling(localAmount: number, currency: CurrencyCode): number {
  const rate = CURRENCIES.currencies[currency].ratePerSterling;
  return Math.round((localAmount / rate) * 100) / 100;
}

/** Total liquid wealth of a player expressed in Sterling equivalent (wallet + cheques). */
export function getPlayerLiquidSterling(player: PlayerState): number {
  let total = player.travellersChequesCount * CURRENCIES.travellersChequeValueSterling;
  for (const code of ALL_CURRENCY_CODES) {
    total += localToSterling(player.wallet[code], code);
  }
  return Math.round(total * 100) / 100;
}

/**
 * Official Bank / Bureau de Change / Thos. Cook conversion.
 * Per the rulebook, a player may only convert INTO the local currency of the area they are currently in.
 */
export function convertCurrencyOfficial(
  player: PlayerState,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  cityCurrency: CurrencyCode,
  sterlingValue: number
): PlayerState {
  if (sterlingValue <= 0) {
    throw new Error('Exchange amount must be positive.');
  }
  if (fromCurrency === toCurrency) {
    throw new Error('Source and target currencies must differ.');
  }
  if (toCurrency !== cityCurrency) {
    throw new Error(`Official conversion blocked: may only exchange into local currency (${cityCurrency}).`);
  }
  const fromCost = sterlingToLocal(sterlingValue, fromCurrency);
  if (player.wallet[fromCurrency] + 1e-6 < fromCost) {
    throw new Error(`Insufficient ${fromCurrency}: need ${fromCost}, have ${player.wallet[fromCurrency]}.`);
  }
  const gained = sterlingToLocal(sterlingValue, toCurrency);
  return {
    ...player,
    wallet: {
      ...player.wallet,
      [fromCurrency]: Math.max(0, Math.round((player.wallet[fromCurrency] - fromCost) * 100) / 100),
      [toCurrency]: Math.round((player.wallet[toCurrency] + gained) * 100) / 100,
    },
  };
}

/** Exchanges one £200 Traveller's Cheque directly into the player's current local currency. */
export function cashTravellersCheque(player: PlayerState, localCurrency: CurrencyCode): PlayerState {
  if (player.travellersChequesCount <= 0) {
    throw new Error("No Traveller's Cheques available to cash.");
  }
  const gained = sterlingToLocal(CURRENCIES.travellersChequeValueSterling, localCurrency);
  return {
    ...player,
    travellersChequesCount: player.travellersChequesCount - 1,
    wallet: {
      ...player.wallet,
      [localCurrency]: Math.round((player.wallet[localCurrency] + gained) * 100) / 100,
    },
  };
}

/** Cost of buying a souvenir in a city (£60 Sterling equivalent in local currency). */
export function getSouvenirCostLocal(currency: CurrencyCode): number {
  return sterlingToLocal(CURRENCIES.souvenirCostSterling, currency);
}

/** Pawn a souvenir to the Bank for £30 Sterling equivalent in any chosen currency. */
export function pawnSouvenir(
  player: PlayerState,
  cityId: string,
  payoutCurrency: CurrencyCode
): PlayerState {
  const idx = player.souvenirs.indexOf(cityId);
  if (idx === -1) {
    throw new Error(`Player does not own a souvenir from ${cityId}.`);
  }
  const nextSouvenirs = [...player.souvenirs];
  nextSouvenirs.splice(idx, 1);
  const payout = sterlingToLocal(CURRENCIES.pawnValueSterling, payoutCurrency);
  return {
    ...player,
    souvenirs: nextSouvenirs,
    pawnedSouvenirs: [
      ...player.pawnedSouvenirs,
      {
        cityId,
        pawnedForSterling: CURRENCIES.pawnValueSterling,
        redeemSterling: CURRENCIES.pawnRedeemSterling,
      },
    ],
    wallet: {
      ...player.wallet,
      [payoutCurrency]: Math.round((player.wallet[payoutCurrency] + payout) * 100) / 100,
    },
  };
}

/** Redeem a pawned souvenir from the Bank for £40 (£30 + £10 commission) in any currency. */
export function redeemPawnedSouvenir(
  player: PlayerState,
  cityId: string,
  paymentCurrency: CurrencyCode
): PlayerState {
  const idx = player.pawnedSouvenirs.findIndex((s) => s.cityId === cityId);
  if (idx === -1) {
    throw new Error(`No pawned souvenir found for ${cityId}.`);
  }
  const cost = sterlingToLocal(CURRENCIES.pawnRedeemSterling, paymentCurrency);
  if (player.wallet[paymentCurrency] + 1e-6 < cost) {
    throw new Error(`Insufficient ${paymentCurrency} to redeem souvenir (need ${cost}).`);
  }
  const nextPawned = [...player.pawnedSouvenirs];
  nextPawned.splice(idx, 1);
  return {
    ...player,
    pawnedSouvenirs: nextPawned,
    souvenirs: [...player.souvenirs, cityId],
    wallet: {
      ...player.wallet,
      [paymentCurrency]: Math.max(0, Math.round((player.wallet[paymentCurrency] - cost) * 100) / 100),
    },
  };
}
