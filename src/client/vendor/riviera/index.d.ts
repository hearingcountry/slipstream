import type * as THREE from "three";
import type { CityMap } from "../../lib/nightflight-map";

export interface TownMaps { stone: THREE.Texture; noise: THREE.Texture; reflection: THREE.Texture; photos?: Array<{ map: THREE.Texture; box: [west: number, north: number, east: number, south: number] }> }
export interface TownView { camera: THREE.PerspectiveCamera; time: number; quality: number }
export type TownStyle = "riviera" | "modern" | "night";
export interface TownPlan {
  skip?: number[]; infills?: number[][];
  townStyle?: TownStyle;
  landmarks?: (g: THREE.Group, maps: TownMaps, town: unknown) => unknown[];
}
export interface BuiltTown {
  root: THREE.Group; ground: THREE.Material | null; fleet: { root: THREE.Group } | null;
  people: { patrons: Array<[at: THREE.Vector3, angle: number, ...rest: unknown[]]>; perches: Array<{ from: THREE.Vector3; to: THREE.Vector3; orientation?: number }> };
  update: (view: TownView) => void;
}
export function openMap(map: CityMap, turn?: number): void;
export function makeNoise(): THREE.DataTexture;
export function landGeometry(land: NonNullable<CityMap["land"]>): THREE.BufferGeometry;
export function landHeight(land: THREE.BufferGeometry): (x: number, z: number, fallback?: number, corners?: number[]) => number;
export function buildTown(plan: TownPlan & {
  land: THREE.BufferGeometry | null; height: (x: number, z: number, fallback?: number) => number; maps: TownMaps; night: { value: number }; boats?: boolean;
  blocked?: (points: THREE.Vector2[]) => boolean; plant?: (x: number, z: number) => boolean; streets?: (x: number, z: number) => boolean;
}): BuiltTown;
