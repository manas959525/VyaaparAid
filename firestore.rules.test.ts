import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rulesText = fs.readFileSync('firestore.rules', 'utf8');

test('firestore.rules enforces rules_version 2 and default-deny catch-all', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces email_verified, isValidId, and server request.time timestamps', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /request\.time/);
});

test('firestore.rules validates all 5 blueprint paths with isValid helpers and affectedKeys().hasOnly', () => {
  for (const fnName of [
    'isValidStoreProfile',
    'isValidProduct',
    'isValidCustomer',
    'isValidSale',
    'isValidLedgerRecord',
  ]) {
    assert.ok(rulesText.includes(`function ${fnName}(`), `Missing helper ${fnName}`);
  }
  assert.ok(rulesText.includes('affectedKeys().hasOnly('), 'Missing affectedKeys().hasOnly() update guards');
  assert.ok(!rulesText.includes('allow read: if isSignedIn();'), 'Forbidden blanket read rule present');
  assert.ok(!rulesText.includes('allow list: if isSignedIn();'), 'Forbidden blanket list rule present');
});
