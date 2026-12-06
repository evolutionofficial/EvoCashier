// Stock movement rules: sales consumption, voids, stock opname and waste.
// Pure functions only. Rules follow docs/SPEC.md "Aturan hitung".

import { roundRp } from './money';

export type MovementType = 'purchase' | 'sale' | 'void' | 'waste' | 'opname' | 'adjust';

export interface StockMovement {
  ingredientId: number;
  type: MovementType;
  qtyBase: number;
  unitCost: number;
  refId?: number;
  reason?: string;
}

/** Monetary value of a movement in whole Rupiah (negative = stock went out). */
export function movementValue(m: StockMovement): number {
  return roundRp(m.qtyBase * m.unitCost);
}

export interface RecipeForConsumption {
  yieldQty: number;
  items: { ingredientId: number; qtyBase: number }[];
}

/**
 * Total base-unit consumption per ingredient for the given sold lines.
 * Products without a recipe are skipped.
 */
export function saleConsumption(
  lines: { productId: number; qty: number }[],
  recipes: Record<number, RecipeForConsumption>,
): Record<number, number> {
  const out: Record<number, number> = {};
  for (const line of lines) {
    if (!(line.qty > 0)) {
      throw new Error('qty penjualan harus lebih besar dari 0');
    }
    const recipe = recipes[line.productId];
    if (!recipe) continue;
    if (!(recipe.yieldQty > 0)) {
      throw new Error('yieldQty resep harus lebih besar dari 0');
    }
    for (const item of recipe.items) {
      const used = (line.qty * item.qtyBase) / recipe.yieldQty;
      out[item.ingredientId] = (out[item.ingredientId] ?? 0) + used;
    }
  }
  return out;
}

/** One 'sale' movement per consumed ingredient, sorted by ingredientId ascending. */
export function saleMovements(
  consumption: Record<number, number>,
  avgCosts: Record<number, number>,
  refId: number,
): StockMovement[] {
  return Object.keys(consumption)
    .map(Number)
    .sort((a, b) => a - b)
    .map((ingredientId) => {
      const avgCost = avgCosts[ingredientId];
      if (avgCost === undefined) {
        throw new Error(`avgCost untuk bahan ${ingredientId} tidak ada`);
      }
      return {
        ingredientId,
        type: 'sale' as const,
        qtyBase: -consumption[ingredientId],
        unitCost: avgCost,
        refId,
      };
    });
}

/** Reverses original movements: opposite sign, type 'void', same unitCost. */
export function voidMovements(original: StockMovement[], refId: number): StockMovement[] {
  return original.map((m) => ({
    ingredientId: m.ingredientId,
    type: 'void' as const,
    qtyBase: -m.qtyBase,
    unitCost: m.unitCost,
    refId,
  }));
}

const EPSILON = 1e-9;

/** Stock opname adjustment. Returns null when counted stock equals system stock. */
export function opnameMovement(p: {
  ingredientId: number;
  systemQty: number;
  countedQty: number;
  avgCost: number;
}): StockMovement | null {
  if (!(p.countedQty >= 0)) {
    throw new Error('countedQty tidak boleh negatif');
  }
  const diff = p.countedQty - p.systemQty;
  if (Math.abs(diff) <= EPSILON) return null;
  return {
    ingredientId: p.ingredientId,
    type: 'opname',
    qtyBase: diff,
    unitCost: p.avgCost,
  };
}

/** Waste of damaged ingredients. Requires a positive quantity and a non-empty reason. */
export function wasteMovement(p: {
  ingredientId: number;
  qtyBase: number;
  avgCost: number;
  reason: string;
}): StockMovement {
  if (!(p.qtyBase > 0)) {
    throw new Error('qty bahan rusak harus lebih besar dari 0');
  }
  const reason = p.reason.trim();
  if (reason === '') {
    throw new Error('alasan bahan rusak wajib diisi');
  }
  return {
    ingredientId: p.ingredientId,
    type: 'waste',
    qtyBase: -p.qtyBase,
    unitCost: p.avgCost,
    reason,
  };
}
