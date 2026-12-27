import perimeterRaw from '../data/perimeter.json';
import routesRaw from '../data/routes.json';
import { FARES } from './economy';
import type { FareEntry, GameState, MarkerType, PerimeterSpace, RouteSegment, TransportMode } from './types';

export const PERIMETER = perimeterRaw as unknown as PerimeterSpace[];
export const ROUTES = routesRaw as unknown as RouteSegment[];
export const PERIMETER_SIZE = PERIMETER.length;

export interface PerimeterMoveResult {
  newIndex: number;
  passedOrLandedBank: boolean;
  landedSpace: PerimeterSpace;
  shortcutTargetIndex: number | null;
}

/** Moves the outer token clockwise around the 32-space perimeter board. */
export function computePerimeterMove(currentIndex: number, steps: number): PerimeterMoveResult {
  const rawIndex = currentIndex + steps;
  const passedOrLandedBank = rawIndex >= PERIMETER_SIZE;
  const newIndex = rawIndex % PERIMETER_SIZE;
  const landedSpace = PERIMETER[newIndex];

  let shortcutTargetIndex: number | null = null;
  if (landedSpace.type === 'SHORTCUT' && typeof landedSpace.targetIndex === 'number') {
    shortcutTargetIndex = landedSpace.targetIndex;
  } else if (landedSpace.type === 'PAPERS_NOT_IN_ORDER') {
    shortcutTargetIndex = 6; // British Consulate
  }

  return {
    newIndex,
    passedOrLandedBank,
    landedSpace,
    shortcutTargetIndex,
  };
}

/** Looks up the route segment connecting two cities by mode (handling bidirectional routes). */
export function findRoute(
  fromCityId: string,
  toCityId: string,
  mode: TransportMode
): { route: RouteSegment; reversed: boolean } | null {
  for (const route of ROUTES) {
    if (route.mode !== mode) continue;
    if (route.from === fromCityId && route.to === toCityId) {
      return { route, reversed: false };
    }
    if (route.bidirectional && route.to === fromCityId && route.from === toCityId) {
      return { route, reversed: true };
    }
  }
  return null;
}

export interface PurchasableTicketOption {
  fare: FareEntry;
  routeId: string;
  steps: number;
}

/** Returns all ticket options purchasable from `cityId` for the given allowed transport modes. */
export function getAvailableTickets(
  cityId: string,
  allowedModes: TransportMode[]
): PurchasableTicketOption[] {
  const cityFares = FARES[cityId];
  if (!cityFares) return [];
  const options: PurchasableTicketOption[] = [];
  for (const fare of cityFares.routes) {
    if (!allowedModes.includes(fare.mode)) continue;
    const match = findRoute(cityId, fare.to, fare.mode);
    options.push({
      fare,
      routeId: match ? match.route.id : `${cityId}__${fare.to}__${fare.mode}`,
      steps: match ? match.route.steps : 4,
    });
  }
  return options;
}

/** Returns markers ordered strictly from the player's embarkation city toward destination. */
export function getOrderedMarkers(route: RouteSegment, reversed: boolean): MarkerType[] {
  return reversed ? [...route.markers].reverse() : [...route.markers];
}

export interface TransitStepResult {
  status: 'MOVED' | 'ARRIVED' | 'OVERSHOT_IGNORED' | 'BLOCKED_MARKER_IGNORED';
  newStepIndex: number;
  triggeredRisk: boolean;
}

/**
 * Resolves a single inner-token transit move along the player's active route ticket.
 * - Requires exact roll to reach destination city.
 * - Cannot end on a marker already occupied by another player on the exact same route/position.
 * - Passing over occupied markers or Risk markers is allowed.
 */
export function evaluateTransitRoll(
  state: GameState,
  playerId: string,
  roll: number
): TransitStepResult {
  const player = state.players[playerId];
  const ticket = player?.activeTicket;
  if (!ticket) {
    throw new Error(`Player ${playerId} is not currently holding an active transit ticket.`);
  }

  const targetStep = ticket.stepIndex + roll;
  if (targetStep > ticket.totalSteps) {
    return { status: 'OVERSHOT_IGNORED', newStepIndex: ticket.stepIndex, triggeredRisk: false };
  }

  if (targetStep === ticket.totalSteps) {
    return { status: 'ARRIVED', newStepIndex: targetStep, triggeredRisk: false };
  }

  const routeLookup = findRoute(ticket.fromCityId, ticket.toCityId, ticket.mode);
  const occupied = Object.values(state.players).some((other) => {
    if (other.id === playerId || !other.activeTicket) return false;
    if (other.activeTicket.routeId !== ticket.routeId) return false;
    if (other.activeTicket.fromCityId === ticket.fromCityId) {
      return other.activeTicket.stepIndex === targetStep;
    }
    return other.activeTicket.totalSteps - other.activeTicket.stepIndex === targetStep;
  });

  if (occupied) {
    return { status: 'BLOCKED_MARKER_IGNORED', newStepIndex: ticket.stepIndex, triggeredRisk: false };
  }

  let triggeredRisk = false;
  if (routeLookup) {
    const orderedMarkers = getOrderedMarkers(routeLookup.route, routeLookup.reversed);
    triggeredRisk = orderedMarkers[targetStep - 1] === 'R';
  }

  return { status: 'MOVED', newStepIndex: targetStep, triggeredRisk };
}
