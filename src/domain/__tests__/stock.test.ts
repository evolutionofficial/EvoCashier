import {
  movementValue,
  opnameMovement,
  saleConsumption,
  saleMovements,
  voidMovements,
  wasteMovement,
  type StockMovement,
} from '../stock';

const RECIPES = {
  1: {
    yieldQty: 10,
    items: [{ ingredientId: 100, qtyBase: 500 }], // tepung 500 g
  },
};

describe('saleConsumption', () => {
  it('uses qty * qtyBase / yieldQty (3 porsi dari resep 10 porsi => 150 g tepung)', () => {
    const c = saleConsumption([{ productId: 1, qty: 3 }], RECIPES);
    expect(c[100]).toBe(150);
  });

  it('skips products without a recipe', () => {
    const c = saleConsumption([{ productId: 99, qty: 2 }], RECIPES);
    expect(c).toEqual({});
  });

  it('throws when qty is not positive', () => {
    expect(() => saleConsumption([{ productId: 1, qty: 0 }], RECIPES)).toThrow();
  });
});

describe('saleMovements and voidMovements', () => {
  it('produce sale movements that the void movements cancel out', () => {
    const consumption = { 100: 150, 200: 3 };
    const avgCosts = { 100: 20, 200: 2000 };

    const sales = saleMovements(consumption, avgCosts, 7);
    expect(sales.map((m) => m.ingredientId)).toEqual([100, 200]);
    expect(sales.every((m) => m.type === 'sale' && m.qtyBase < 0)).toBe(true);

    const voids = voidMovements(sales, 8);
    for (const ingredientId of [100, 200]) {
      const sumQty =
        sales.filter((m) => m.ingredientId === ingredientId).reduce((s, m) => s + m.qtyBase, 0) +
        voids.filter((m) => m.ingredientId === ingredientId).reduce((s, m) => s + m.qtyBase, 0);
      expect(sumQty).toBe(0);
    }

    const sumValue = [...sales, ...voids].reduce((s, m) => s + movementValue(m), 0);
    expect(sumValue).toBe(0);
    expect(voids.every((m) => m.type === 'void')).toBe(true);
    expect(movementValue(voids[0])).toBe(-movementValue(sales[0]));
  });

  it('throws when avgCost is missing for a consumed ingredient', () => {
    expect(() => saleMovements({ 100: 1 }, {}, 1)).toThrow();
  });
});

describe('opnameMovement', () => {
  it('records a negative difference when counted stock is lower', () => {
    const m = opnameMovement({ ingredientId: 100, systemQty: 500, countedQty: 450, avgCost: 20 });
    expect(m).not.toBeNull();
    expect(m!.qtyBase).toBe(-50);
    expect(movementValue(m!)).toBe(-1000);
    expect(m!.type).toBe('opname');
  });

  it('returns null when there is no difference', () => {
    expect(
      opnameMovement({ ingredientId: 100, systemQty: 500, countedQty: 500, avgCost: 20 }),
    ).toBeNull();
  });

  it('throws when countedQty is negative', () => {
    expect(() =>
      opnameMovement({ ingredientId: 100, systemQty: 5, countedQty: -1, avgCost: 20 }),
    ).toThrow();
  });
});

describe('wasteMovement', () => {
  it('records a negative quantity and value (30 g tepung @20 tumpah)', () => {
    const m = wasteMovement({ ingredientId: 100, qtyBase: 30, avgCost: 20, reason: 'tumpah' });
    expect(m.qtyBase).toBe(-30);
    expect(movementValue(m)).toBe(-600);
    expect(m.type).toBe('waste');
    expect(m.reason).toBe('tumpah');
  });

  it('throws when the reason is blank', () => {
    expect(() =>
      wasteMovement({ ingredientId: 100, qtyBase: 30, avgCost: 20, reason: '   ' }),
    ).toThrow();
  });

  it('throws when qtyBase is not positive', () => {
    expect(() =>
      wasteMovement({ ingredientId: 100, qtyBase: 0, avgCost: 20, reason: 'rusak' }),
    ).toThrow();
  });
});

describe('movementValue', () => {
  it('rounds qtyBase * unitCost to whole Rupiah', () => {
    const m: StockMovement = { ingredientId: 1, type: 'purchase', qtyBase: 2, unitCost: 10.4 };
    expect(movementValue(m)).toBe(21);
  });
});
