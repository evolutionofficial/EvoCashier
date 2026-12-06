import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import {
  addLine,
  calcSaleTotals,
  checkDiscount,
  removeLine,
  setLineNote,
  setLineQty,
  type CartLine,
  type Discount,
  type SaleTotals,
} from '../../domain/cart';

export interface CartProduct {
  productId: number;
  name: string;
  unitPrice: number;
}

export interface CartValue {
  lines: CartLine[];
  discount: Discount | undefined;
  extraFee: number;
  /** Note for the whole sale. */
  note: string;
  /** Customer for a kasbon sale; null when no customer is chosen. */
  customerId: number | null;
  setCustomerId: (id: number | null) => void;
  totals: SaleTotals;
  itemCount: number;
  add: (product: CartProduct, qty?: number, note?: string) => void;
  setQty: (index: number, qty: number) => void;
  /** Note of one line. */
  setNote: (index: number, note: string) => void;
  remove: (index: number) => void;
  /** Throws when the discount is out of range; the screen validates before calling. */
  setDiscount: (discount: Discount | undefined) => void;
  setExtraFee: (fee: number) => void;
  setSaleNote: (note: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartValue | null>(null);

/** Holds the cashier cart for the whole app, so it survives moving between cashier screens. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [discount, setDiscountState] = useState<Discount | undefined>(undefined);
  const [extraFee, setExtraFeeState] = useState(0);
  const [note, setNoteState] = useState('');
  const [customerId, setCustomerIdState] = useState<number | null>(null);

  const add = useCallback((product: CartProduct, qty = 1, lineNote?: string) => {
    setLines((prev) => addLine(prev, product, qty, lineNote));
  }, []);

  const setQty = useCallback((index: number, qty: number) => {
    setLines((prev) => setLineQty(prev, index, qty));
  }, []);

  const setNote = useCallback((index: number, lineNote: string) => {
    setLines((prev) => setLineNote(prev, index, lineNote));
  }, []);

  const remove = useCallback((index: number) => {
    setLines((prev) => removeLine(prev, index));
  }, []);

  const setDiscount = useCallback((d: Discount | undefined) => {
    if (d) checkDiscount(d);
    setDiscountState(d);
  }, []);

  const setExtraFee = useCallback((fee: number) => {
    setExtraFeeState(fee);
  }, []);

  const setSaleNote = useCallback((text: string) => {
    setNoteState(text);
  }, []);

  const setCustomerId = useCallback((id: number | null) => {
    setCustomerIdState(id);
  }, []);

  const clear = useCallback(() => {
    setLines([]);
    setDiscountState(undefined);
    setExtraFeeState(0);
    setNoteState('');
    setCustomerIdState(null);
  }, []);

  const totals = useMemo(
    () => calcSaleTotals({ lines, discount, extraFee }),
    [lines, discount, extraFee],
  );

  const itemCount = useMemo(() => lines.reduce((sum, l) => sum + l.qty, 0), [lines]);

  const value: CartValue = {
    lines,
    discount,
    extraFee,
    note,
    customerId,
    setCustomerId,
    totals,
    itemCount,
    add,
    setQty,
    setNote,
    remove,
    setDiscount,
    setExtraFee,
    setSaleNote,
    clear,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/** The cashier cart. Must be used inside CartProvider. */
export function useCart(): CartValue {
  const cart = useContext(CartContext);
  if (!cart) {
    throw new Error('useCart harus dipakai di dalam CartProvider');
  }
  return cart;
}
