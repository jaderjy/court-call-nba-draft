import type { SimProfile } from './simProfiles.js';

export type CoverageType = 'drop' | 'switch' | 'blitz';
export type ShotZone = 'rim' | 'mid' | 'three';

export const KERNEL_VERSION: string;
export function clamp(n: number, lo: number, hi: number): number;
export function finite(n: number, fb?: number): number;
export function logit(p: number): number;
export function sigmoid(x: number): number;
export function softmaxProbs(scores: number[]): number[];
export function pickIndex(probs: number[], u: number): number;
export function hashSeed(str: string): [number, number, number, number];
export function createSfc32(seedInput: string | number[]): () => number;
export function interpolateSpacingCurve(nEff: number): { nEff: number; extraHelp: number; rimFg: number; rimShare: number; tov: number };
export function normalizeSimPlayer(player: Record<string, unknown> | SimProfile | null | undefined, extra?: Record<string, unknown>): Record<string, any>;
export function makeReplacementPlayer(slotIdx?: number): Record<string, any>;
export function usageEfficiencyDeltaTS(currentWorkload: number, sustainableWorkload: number, creationSkill: number): number;
export function compileLineupContext(playersInput: unknown[], opts?: Record<string, unknown>): Record<string, any>;
export function assignMatchups(offCtx: Record<string, any>, defCtx: Record<string, any>): number[];
export function computeHelperInfo(offCtx: Record<string, any>, defCtx: Record<string, any>, matchupMap: number[], handlerIdx: number, driverRimPressure: number, rngVal: number): { helped: boolean; helpProb: number; helperIdx: number; exposedOffIdx: number };
export function computeShotPartition(args: Record<string, any>): { p: number; f: number; b: number; a: number; pCleanMake: number; pBlock: number; pMiss: number; pAndOne: number; pMissFoul: number; points: number };
export function drawShotZone(args: Record<string, any>): { zone: ShotZone; probs: number[] };
export function reduceEventsToBox(events: Record<string, any>[], homeBox: Map<string, any>, awayBox: Map<string, any>): { homePts: number; awayPts: number };
export function resolveSinglePossession(offCtx: Record<string, any>, defCtx: Record<string, any>, state: Record<string, any>, rng: () => number, options?: Record<string, any>): { points: number; rebounds: number; clockTicks: number; events: Record<string, any>[]; cause: string | null; isBonus: boolean };
export function simulateFullGame(homeInput: Record<string, any>, awayInput: Record<string, any>, opts?: Record<string, any>): Record<string, any>;
