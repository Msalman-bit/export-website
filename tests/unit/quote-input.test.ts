import { describe, it, expect } from 'vitest';
import { readMoney, readQuantity, readQuoteLines, readShipping, quoteTotal, readInvoiceAmount } from '@/lib/quote-input';

/* The numbers staff type into a quotation and an invoice: anything out of range is refused with a message naming the
   line, never changed quietly. */
const cols = (rows: [string, string, string][]) => ({
  desc: rows.map((r) => r[0]), sku: rows.map(() => ''), qty: rows.map((r) => r[1]), price: rows.map((r) => r[2]),
});

describe('quotation and invoice numbers typed by staff', () => {
  it('reads amounts with a point or a comma, and refuses minus signs, letters and other spellings', () => {
    expect(readMoney('11.40')).toBe(11.4);
    expect(readMoney('11,40')).toBe(11.4);
    expect(readMoney(' 380 ')).toBe(380);
    expect(readMoney('2.105')).toBe(2.11);
    for (const bad of ['-11.40', '1e5', 'abc', '', '1.200,50', '1,200.50', 'Infinity']) expect(readMoney(bad)).toBeNull();
  });

  it('reads whole quantities, with spaces or commas between thousands', () => {
    expect(readQuantity('500')).toBe(500);
    expect(readQuantity('1,000')).toBe(1000);
    expect(readQuantity('1 000')).toBe(1000);
    for (const bad of ['-5', '2.5', '1e3', 'ten', '']) expect(readQuantity(bad)).toBeNull();
  });

  it('keeps good lines and leaves out empty rows and blank quantities, as before', () => {
    const r = readQuoteLines(cols([['Match football', '500', '11.40'], ['Training bibs', '100', ''], ['', '', ''], ['Left out', '', '5']]));
    expect(r).toEqual({ lines: [
      { description: 'Match football', sku: '', quantity: 500, unitPrice: '11.40' },
      { description: 'Training bibs', sku: '', quantity: 100, unitPrice: '0.00' },
    ] });
  });

  it('refuses a quantity of 0, a negative, decimal or huge quantity, and names the line', () => {
    for (const q of ['0', '-5', '2.5', '1000001', '99999999999999999999', '1e400']) {
      const r = readQuoteLines(cols([['Ball', '10', '1'], ['Bibs', q, '2']]));
      expect(r).toEqual({ error: 'Line 2: the quantity must be a whole number from 1 to 1,000,000.' });
    }
    expect(readQuoteLines(cols([['Ball', '1000000', '1']]))).toHaveProperty('lines');
  });

  it('refuses a negative or huge unit price, and names the line', () => {
    for (const p of ['-11.40', '1000001', '1e9', 'free']) {
      expect(readQuoteLines(cols([['Ball', '10', p]]))).toEqual({ error: 'Line 1: the unit price must be a number from 0 to 1,000,000, for example 11.40.' });
    }
  });

  it('checks the shipping cost, the total and the invoice amount', () => {
    expect(readShipping('')).toBe(0);
    expect(readShipping('380')).toBe(380);
    expect(readShipping('-380')).toHaveProperty('error');
    expect(readShipping('2000000')).toHaveProperty('error');
    const big = readQuoteLines(cols([['A', '1000000', '1000000']]));
    expect(quoteTotal('lines' in big ? big.lines : [], 0)).toHaveProperty('error'); // more than the database holds
    expect(quoteTotal([{ description: 'A', sku: '', quantity: 500, unitPrice: '11.40' }], 380)).toBe(6080);
    expect(readInvoiceAmount('6290.00')).toBe(6290);
    for (const bad of ['0', '-1', '', '1000000001', 'abc']) expect(readInvoiceAmount(bad)).toHaveProperty('error');
  });
});
