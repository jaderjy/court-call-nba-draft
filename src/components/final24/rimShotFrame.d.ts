export type ShotEnding = 'miss' | 'bank' | 'roll' | 'swish';

export interface ShotTiming {
  contact: number;
  lights: number;
  score: number;
}

export interface ShotFrameState {
  s: number;
  x: number;
  y: number;
  z: number;
  spin: number;
  tension: number;
  zoom: number;
  lights: number;
  sinceNet: number;
  sinceHit: number;
  kind: ShotEnding;
}

export interface ShotImages {
  arena: HTMLImageElement;
  soft: HTMLImageElement;
  off: HTMLImageElement;
  on: HTMLImageElement;
  front: HTMLImageElement;
  ball: HTMLImageElement;
}

export interface ShotView {
  w: number;
  h: number;
}

export declare const RZ: number;
export declare const RR: number;
export declare const BR: number;

export declare function timing(ending: ShotEnding): ShotTiming;
export declare function shotFrame(t: number, ending: ShotEnding): ShotFrameState;
export declare function drawShot(
  ctx: CanvasRenderingContext2D,
  frame: ShotFrameState,
  images: ShotImages,
  view: ShotView
): void;
