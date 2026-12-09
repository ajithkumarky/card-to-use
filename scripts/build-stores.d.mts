import type { StoreTile } from '../src/core/stores';
export function queryFor(osm: string[]): string;
export function pointsOf(elements: unknown[]): [number, number][];
export function toTiles(byBrand: Record<string, [number, number][]>): [string, StoreTile][];
export function merchantOf(el: { tags?: Record<string, string> }, index: Map<string, string>): string | undefined;
