import luckRaw from '../data/luck-cards.json';
import riskRaw from '../data/risk-cards.json';
import type { LuckCard, RiskCard, TransportMode } from './types';

interface LuckDeckFile {
  cards: LuckCard[];
}

interface RiskDeckFile {
  cards: RiskCard[];
}

export const LUCK_CARDS: LuckCard[] = (luckRaw as unknown as LuckDeckFile).cards;
export const RISK_CARDS: RiskCard[] = (riskRaw as unknown as RiskDeckFile).cards;

export const LUCK_CARD_MAP: Record<string, LuckCard> = Object.fromEntries(
  LUCK_CARDS.map((c) => [c.id, c])
);

export const RISK_CARD_MAP: Record<string, RiskCard> = Object.fromEntries(
  RISK_CARDS.map((c) => [c.id, c])
);

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildShuffledDeck(cards: Array<{ id: string; quantity: number }>): string[] {
  const expanded: string[] = [];
  for (const card of cards) {
    for (let i = 0; i < card.quantity; i++) {
      expanded.push(card.id);
    }
  }
  return shuffleArray(expanded);
}

export function drawFromDeck(
  drawPile: string[],
  discardPile: string[]
): { cardId: string | null; nextDraw: string[]; nextDiscard: string[] } {
  let pool = [...drawPile];
  let discard = [...discardPile];
  if (pool.length === 0) {
    if (discard.length === 0) {
      return { cardId: null, nextDraw: [], nextDiscard: [] };
    }
    pool = shuffleArray(discard);
    discard = [];
  }
  const [cardId, ...rest] = pool;
  return { cardId, nextDraw: rest, nextDiscard: discard };
}

export function riskAppliesToMode(card: RiskCard, mode: TransportMode): boolean {
  if (card.applicableModes.includes(mode)) return true;
  if (mode === 'rail_sea') {
    return card.applicableModes.includes('rail') || card.applicableModes.includes('sea');
  }
  return false;
}
