import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCsvDocument, formatLakhs, sanitizeCsvCell } from './formatters';

test('formatLakhs switches between Lakhs and Crores cleanly', () => {
  assert.equal(formatLakhs(42.5), '₹42.50 L');
  assert.equal(formatLakhs(125), '₹1.25 Cr');
  assert.equal(formatLakhs(0), '₹0.00 L');
});

test('sanitizeCsvCell neutralizes formula injection prefixes', () => {
  assert.equal(sanitizeCsvCell('=CMD|"/c calc"!A0'), '"\'=CMD|""/c calc""!A0"');
  assert.equal(sanitizeCsvCell('+100'), '"\'+100"');
  assert.equal(sanitizeCsvCell('-50'), '"\'-50"');
  assert.equal(sanitizeCsvCell('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(sanitizeCsvCell('Normal text'), '"Normal text"');
});

test('buildCsvDocument produces RFC-style quoted CSV rows', () => {
  const csv = buildCsvDocument(['Code', 'Title'], [['MP-1', 'Road, Ward 3']]);
  assert.equal(csv, '"Code","Title"\r\n"MP-1","Road, Ward 3"');
});
