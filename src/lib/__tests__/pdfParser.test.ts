import { parsePdfTransactions, type ParsedTransaction } from '../pdfParser';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Contains entirely fictional transactions; no personal or financial data.
const syntheticStatement = () => readFileSync(join(__dirname, 'fixtures', 'synthetic-bank-statement.pdf'));

describe('PDF Parser', () => {
    let transactions: ParsedTransaction[];
    beforeAll(async () => {
        transactions = await parsePdfTransactions(syntheticStatement());
    });
    test('parses the synthetic PDF without errors', () => {
        expect(transactions.length).toBeGreaterThan(40);
    });
    test('does not silently discard or duplicate statement rows', () => {
        expect(transactions).toHaveLength(45);
    });
    test('excludes items paid section', () => {
        expect(transactions.some(tx => [88.88, 99.99].includes(Math.abs(tx.amount)))).toBe(false);
    });
    test('preserves debit and credit signs and descriptions', () => {
        expect(transactions.find(tx => tx.description.includes('Example Books'))?.amount).toBeCloseTo(-17.55, 2);
        expect(transactions.find(tx => tx.description.includes('Example Employer'))?.amount).toBeCloseTo(2100, 2);
    });
    test('excludes balance rows and keeps meaningful descriptions', () => {
        expect(transactions.every(tx => tx.description.length > 3 && !/^(ACH|POS|Beginning Balance|Ending Balance)$/i.test(tx.description))).toBe(true);
    });
    test('extracts dates from the statement period', () => {
        expect(transactions.find(tx => tx.description.includes('Example Books'))?.date).toBe('2025-07-25');
        expect(transactions.every(tx => /^2025-(07|08)-(0[1-9]|[12][0-9]|3[01])$/.test(tx.date))).toBe(true);
    });
});
