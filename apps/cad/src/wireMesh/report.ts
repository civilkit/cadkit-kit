// What the mesh is made of: straight wires, their length and weight, and how skewed the cells are.
import { at, netEdges, type Net } from './drape';

export interface WireReport { wires: number; length: number; weight: number; cells: number; coverage: number; typicalSkew: number; worstSkew: number; over25: number; over40: number }

/** `density` in kg/m3; length in mm, weight in grams. */
export function wireReport(net: Net, density: number): WireReport {
  const runs = new Map<string, number[]>();   // one line of the grid: the positions of its pieces along it
  const edges = netEdges(net);
  for (const [a, b] of edges) {
    const [i, j] = at(a), [, l] = at(b);
    const k = j === l ? `j${j}` : `i${i}`, list = runs.get(k);
    if (list) list.push(j === l ? i : j); else runs.set(k, [j === l ? i : j]);
  }
  let wires = 0;
  for (const list of runs.values()) { list.sort((a, b) => a - b); wires += list.filter((v, n) => n === 0 || v !== list[n - 1]! + 1).length; }
  const length = edges.length * net.cell, skew = [...net.cells.values()].sort((a, b) => a - b);
  return {
    wires, length, weight: (Math.PI * (net.wire / 2) ** 2 * length * density) / 1e6, cells: skew.length, coverage: net.coverage,
    typicalSkew: skew[skew.length >> 1] ?? 0, worstSkew: skew[skew.length - 1] ?? 0, over25: skew.filter((s) => s > 25).length, over40: skew.filter((s) => s > 40).length,
  };
}
