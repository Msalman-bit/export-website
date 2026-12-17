import type { QuoteLine } from './db/schema';

/* The numbers staff type into a quotation (lines, shipping) and an invoice, checked on the server: a minus sign, a
   decimal quantity, a number written another way ("1e5") or an amount too large for the database is refused with a
   message that names the field, never quietly changed into something else (a price turned into 0 would put a free
   item on a quotation sent to a customer). */

export const MAX_QUANTITY = 1_000_000;
export const MAX_PRICE = 1_000_000; // a unit price, and the shipping cost
export const MAX_INVOICE = 1_000_000_000;
const MAX_TOTAL = 999_999_999_999.99; // the largest amount the database column holds (numeric 14,2)

/** A money amount as staff type it: digits with an optional decimal point or comma ("11.40", "11,40", "380").
    Null for anything else: a minus sign, letters, "1e5", thousands separators ("1.200,50"). Rounded to cents. */
export function readMoney(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * 100) / 100;
}

/** A quantity: a whole number, with spaces or commas between thousands allowed ("1,000", "1 000"). Null otherwise. */
export function readQuantity(raw: string): number | null {
  const t = raw.trim().replace(/[\s,]/g, '');
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** The quotation's lines from the form's columns (one entry per row, in order). A row without a description, or with
    the quantity left blank, is left out, as before; any other row must have a quantity from 1 to 1,000,000 and a unit
    price from 0 to 1,000,000 (blank: 0). Row numbers in the messages match the form's "Line 1", "Line 2"… */
export function readQuoteLines(cols: { desc: string[]; sku: string[]; qty: string[]; price: string[] }): { lines: QuoteLine[] } | { error: string } {
  const lines: QuoteLine[] = [];
  for (let i = 0; i < cols.desc.length; i++) {
    const description = (cols.desc[i] ?? '').trim().slice(0, 200);
    const qtyRaw = (cols.qty[i] ?? '').trim();
    if (!description || !qtyRaw) continue;
    const quantity = readQuantity(qtyRaw);
    if (quantity === null || quantity < 1 || quantity > MAX_QUANTITY) {
      return { error: `Line ${i + 1}: the quantity must be a whole number from 1 to 1,000,000.` };
    }
    const priceRaw = (cols.price[i] ?? '').trim();
    const price = priceRaw ? readMoney(priceRaw) : 0;
    if (price === null || price > MAX_PRICE) {
      return { error: `Line ${i + 1}: the unit price must be a number from 0 to 1,000,000, for example 11.40.` };
    }
    lines.push({ description, sku: (cols.sku[i] ?? '').trim().slice(0, 60), quantity, unitPrice: price.toFixed(2) });
  }
  return { lines };
}

/** The shipping cost (blank: 0), from 0 to 1,000,000. */
export function readShipping(raw: string): number | { error: string } {
  if (!raw.trim()) return 0;
  const v = readMoney(raw);
  return v === null || v > MAX_PRICE ? { error: 'The shipping cost must be a number from 0 to 1,000,000, for example 380.' } : v;
}

/** The quotation total, refused when it is more than the database can hold. */
export function quoteTotal(lines: QuoteLine[], shipping: number): number | { error: string } {
  const total = Math.round((lines.reduce((t, l) => t + Number(l.unitPrice) * l.quantity, 0) + shipping) * 100) / 100;
  return total > MAX_TOTAL ? { error: 'The total is too large. Check the quantities and unit prices.' } : total;
}

/** An invoice amount: more than 0, up to 1,000,000,000. */
export function readInvoiceAmount(raw: string): number | { error: string } {
  const v = readMoney(raw);
  return v === null || v <= 0 || v > MAX_INVOICE ? { error: 'The invoice amount must be a number above 0 and up to 1,000,000,000, for example 6290.00.' } : v;
}
