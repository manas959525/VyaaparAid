import assert from 'node:assert/strict';
import test from 'node:test';
import { createStarterKiranaSeed } from '../server/seedData.ts';
import { parseVoiceCommandLocally } from './voiceParser.ts';

const seed = createStarterKiranaSeed();

test('parses split Hindi sale with cash and UPI breakdown', () => {
  const parsed = parseVoiceCommandLocally(
    'आज 1200 रुपये की बिक्री हुई, 800 रुपये नकद मिले और 400 रुपये यूपीआई से आए।',
    seed,
    'hi'
  );
  assert.equal(parsed.intent, 'record_sale');
  assert.equal(parsed.needsClarification, false);
  assert.equal(parsed.sale?.cashPaise, 80000);
  assert.equal(parsed.sale?.upiPaise, 40000);
  assert.equal(parsed.sale?.totalPaise, 120000);
});

test('parses stock addition in Hindi with product lookup and estimated value', () => {
  const parsed = parseVoiceCommandLocally('10 किलो चीनी स्टॉक में जोड़ दो।', seed, 'hi');
  assert.equal(parsed.intent, 'stock_add');
  assert.equal(parsed.needsClarification, false);
  assert.equal(parsed.stock?.quantity, 10);
  assert.ok(parsed.stock?.productName.includes('Sugar'));
  assert.equal(parsed.stock?.updatedQuantity, (parsed.stock?.currentQuantity || 0) + 10);
});

test('parses itemized Hindi sale with multiple products', () => {
  const parsed = parseVoiceCommandLocally('दो किलो चावल और एक किलो दाल बेची।', seed, 'hi');
  assert.equal(parsed.intent, 'record_sale');
  assert.equal(parsed.sale?.items.length, 2);
  assert.equal(parsed.sale?.items[0].quantity, 2);
  assert.equal(parsed.sale?.items[1].quantity, 1);
  assert.equal(parsed.needsClarification, true);
});

test('parses customer credit and repayment accurately', () => {
  const creditGiven = parseVoiceCommandLocally('रमेश को 500 रुपये उधार दिए।', seed, 'hi');
  assert.equal(creditGiven.intent, 'credit_given');
  assert.equal(creditGiven.credit?.customerName, 'Ramesh Verma');
  assert.equal(creditGiven.credit?.amountPaise, 50000);

  const repayment = parseVoiceCommandLocally('रमेश ने 200 रुपये वापस कर दिए।', seed, 'hi');
  assert.equal(repayment.intent, 'credit_repayment');
  assert.equal(repayment.credit?.customerName, 'Ramesh Verma');
  assert.equal(repayment.credit?.amountPaise, 20000);
});

test('supports context-aware multi-turn Maggi stock query followed by add 10', () => {
  const query = parseVoiceCommandLocally('Mere stock mein kitne Maggi packets bache hain?', seed, 'hi');
  assert.equal(query.intent, 'stock_query');
  assert.ok(query.contextUpdate?.productId);
  assert.ok(query.contextUpdate?.productName?.toLowerCase().includes('maggi'));

  const followUp = parseVoiceCommandLocally(
    '10 aur add kar do.',
    seed,
    'hi',
    {
      lastProductId: query.contextUpdate?.productId,
      lastProductName: query.contextUpdate?.productName,
      recentTurns: [],
    },
    'auto'
  );
  assert.equal(followUp.intent, 'stock_add');
  assert.equal(followUp.stock?.productId, query.contextUpdate?.productId);
  assert.equal(followUp.stock?.quantity, 10);
});

test('recovers noisy phonetic ASR speech for previous month profit and respects voiceOutputMode', () => {
  const parsed = parseVoiceCommandLocally('Pickle mahine kitten ka profit hub?', seed, 'hi', undefined, 'en');
  assert.equal(parsed.intent, 'profit_query');
  assert.equal(parsed.timePeriod, 'previous_month');
  assert.equal(parsed.detectedLanguage, 'en');
  assert.ok(parsed.queryResult?.valueText.startsWith('₹'));
});

test('parses cash balance, online payment total, today sales, and screen navigation', () => {
  const todaySales = parseVoiceCommandLocally("Show me today's sales.", seed, 'en');
  assert.equal(todaySales.intent, 'revenue_query');
  assert.equal(todaySales.timePeriod, 'today');

  const cash = parseVoiceCommandLocally('Galle mein kitna cash hai?', seed, 'hi');
  assert.equal(cash.intent, 'cash_balance_query');
  assert.ok(cash.queryResult?.valueText.startsWith('₹'));

  const upi = parseVoiceCommandLocally('Aaj UPI se kitna paisa aaya?', seed, 'hi');
  assert.equal(upi.intent, 'online_payment_query');
  assert.ok(upi.queryResult?.valueText.startsWith('₹'));

  const nav = parseVoiceCommandLocally('Open inventory', seed, 'en');
  assert.equal(nav.intent, 'navigate');
  assert.equal(nav.targetTab, 'inventory');
});

test('parses profit query, cash closing, reminder, and daily activity summary', () => {
  const profit = parseVoiceCommandLocally('Show my total profit for this week.', seed, 'en');
  assert.equal(profit.intent, 'profit_query');
  assert.ok(profit.queryResult?.valueText.startsWith('₹'));

  const closing = parseVoiceCommandLocally('आज का कैश क्लोजिंग कर दो।', seed, 'hi');
  assert.equal(closing.intent, 'cash_closing');

  const reminder = parseVoiceCommandLocally('कल सुबह 10 बजे सप्लायर को पेमेंट की याद दिलाना।', seed, 'hi');
  assert.equal(reminder.intent, 'create_reminder');

  const daily = parseVoiceCommandLocally('आज दुकान में क्या-क्या हुआ?', seed, 'hi');
  assert.equal(daily.intent, 'daily_summary');
});

test('supports Devanagari numerals, compound Hindi numbers, and fuzzy phonetic product/customer matching', () => {
  const devStock = parseVoiceCommandLocally('१० किलो चीनी स्टॉक में जोड़ दो।', seed, 'hi');
  assert.equal(devStock.intent, 'stock_add');
  assert.equal(devStock.stock?.quantity, 10);
  assert.ok(devStock.stock?.productName.includes('Sugar'));

  const compoundSale = parseVoiceCommandLocally('आज डेढ़ सौ रुपये यूपीआई से बिक्री हुई।', seed, 'hi');
  assert.equal(compoundSale.intent, 'record_sale');
  assert.equal(compoundSale.sale?.upiPaise, 15000);

  const fuzzyMaggi = parseVoiceCommandLocally('Magi ke kitne packet hain?', seed, 'hi');
  assert.equal(fuzzyMaggi.intent, 'stock_query');
  assert.ok(fuzzyMaggi.contextUpdate?.productName?.toLowerCase().includes('maggi'));

  const fuzzyCust = parseVoiceCommandLocally('Rmesh ne 200 wapas kiye.', seed, 'hi');
  assert.equal(fuzzyCust.intent, 'credit_repayment');
  assert.equal(fuzzyCust.credit?.customerName, 'Ramesh Verma');
  assert.equal(fuzzyCust.credit?.amountPaise, 20000);
});

test('parses GST query, cash drawer withdrawal/deposit, supplier PO, new customer, and mixed Cash+Udhar sale', () => {
  const gst = parseVoiceCommandLocally('Is mahine ka GST kitna banta hai?', seed, 'hi');
  assert.equal(gst.intent, 'gst_query');
  assert.ok(gst.queryResult?.valueText.startsWith('₹'));
  assert.equal(gst.queryResult?.suggestedTab, 'tax');

  const withdraw = parseVoiceCommandLocally('Galle se 500 rupaye nikale', seed, 'hi');
  assert.equal(withdraw.intent, 'cash_movement');
  assert.equal(withdraw.cashMovement?.type, 'withdrawal');
  assert.equal(withdraw.cashMovement?.amountPaise, 50000);

  const deposit = parseVoiceCommandLocally('Galle mein 2000 jama kiye', seed, 'hi');
  assert.equal(deposit.intent, 'cash_movement');
  assert.equal(deposit.cashMovement?.type, 'deposit');
  assert.equal(deposit.cashMovement?.amountPaise, 200000);

  const po = parseVoiceCommandLocally('20 kg Basmati Rice order kar do', seed, 'hi');
  assert.equal(po.intent, 'create_po');
  assert.equal(po.purchaseOrder?.quantity, 20);
  assert.ok(po.purchaseOrder?.productName.includes('Basmati'));

  const newCust = parseVoiceCommandLocally('Naya grahak Rahul Verma add karo', seed, 'hi');
  assert.equal(newCust.intent, 'add_customer');
  assert.equal(newCust.customerCreate?.name, 'Rahul Verma');

  const mixedSplit = parseVoiceCommandLocally(
    '500 ka saman becha, 300 cash aur 200 Ramesh ke khate mein',
    seed,
    'hi'
  );
  assert.equal(mixedSplit.intent, 'record_sale');
  assert.equal(mixedSplit.sale?.paymentMethod, 'split');
  assert.equal(mixedSplit.sale?.cashPaise, 30000);
  assert.equal(mixedSplit.sale?.creditPaise, 20000);
  assert.equal(mixedSplit.sale?.customerName, 'Ramesh Verma');
});

test('converts grams to kg and darjan/dozen to count units accurately', () => {
  const halfKgSugar = parseVoiceCommandLocally('500 gram sugar bechi cash mein', seed, 'hi');
  const sugarProd = seed.products.find((p) => p.name.toLowerCase().includes('sugar'))!;
  assert.equal(halfKgSugar.intent, 'record_sale');
  assert.equal(halfKgSugar.needsClarification, false);
  assert.equal(halfKgSugar.sale?.items[0].quantity, 0.5);
  assert.equal(halfKgSugar.sale?.cashPaise, Math.round(0.5 * sugarProd.sellingPricePaise));

  const twoDozenMaggi = parseVoiceCommandLocally('2 darjan Maggi add karo', seed, 'hi');
  assert.equal(twoDozenMaggi.intent, 'stock_add');
  assert.equal(twoDozenMaggi.stock?.quantity, 24);
  assert.ok(twoDozenMaggi.stock?.productName.toLowerCase().includes('maggi'));
});

test('answers product rate (price_query) and expiry check (expiry_query) from live store catalog', () => {
  const rate = parseVoiceCommandLocally('Maggi ka rate kya hai?', seed, 'hi');
  assert.equal(rate.intent, 'price_query');
  assert.equal(rate.needsClarification, false);
  assert.ok(rate.queryResult?.valueText.includes('₹14'));

  const expiry = parseVoiceCommandLocally('Kaun sa saman expire hone wala hai?', seed, 'hi');
  assert.equal(expiry.intent, 'expiry_query');
  assert.equal(expiry.needsClarification, false);
  assert.ok((expiry.queryResult?.details?.length || 0) >= 1);
});

test('resolves pendingDraft clarification follow-ups via spoken payment mode or customer', () => {
  const draft = parseVoiceCommandLocally('दो किलो चावल और एक किलो दाल बेची।', seed, 'hi');
  assert.equal(draft.intent, 'record_sale');
  assert.equal(draft.needsClarification, true);
  const expectedTotal = draft.sale?.totalPaise || 0;
  assert.ok(expectedTotal > 0);

  const upiFollowUp = parseVoiceCommandLocally(
    'UPI se aaye',
    seed,
    'hi',
    {
      pendingDraft: draft,
      recentTurns: [],
    },
    'auto'
  );
  assert.equal(upiFollowUp.intent, 'record_sale');
  assert.equal(upiFollowUp.needsClarification, false);
  assert.equal(upiFollowUp.sale?.paymentMethod, 'upi');
  assert.equal(upiFollowUp.sale?.upiPaise, expectedTotal);

  const udharFollowUp = parseVoiceCommandLocally(
    'Ramesh ke udhar mein likh do',
    seed,
    'hi',
    {
      pendingDraft: draft,
      recentTurns: [],
    },
    'auto'
  );
  assert.equal(udharFollowUp.intent, 'record_sale');
  assert.equal(udharFollowUp.needsClarification, false);
  assert.equal(udharFollowUp.sale?.paymentMethod, 'credit');
  assert.equal(udharFollowUp.sale?.creditPaise, expectedTotal);
  assert.equal(udharFollowUp.sale?.customerName, 'Ramesh Verma');
});

test('supports spoken English number words, overdue khata, low-stock queries, and sale discounts', () => {
  const halfKg = parseVoiceCommandLocally('half kg sugar sold cash', seed, 'en');
  const sugarProd = seed.products.find((p) => p.name.toLowerCase().includes('sugar'))!;
  assert.equal(halfKg.intent, 'record_sale');
  assert.equal(halfKg.detectedLanguageName, 'English');
  assert.equal(halfKg.sale?.items[0].quantity, 0.5);
  assert.equal(halfKg.sale?.cashPaise, Math.round(0.5 * sugarProd.sellingPricePaise));

  const engFiveHundred = parseVoiceCommandLocally('five hundred rupees UPI sale', seed, 'en');
  assert.equal(engFiveHundred.intent, 'record_sale');
  assert.equal(engFiveHundred.sale?.upiPaise, 50000);

  const overdueKhata = parseVoiceCommandLocally('Aaj kiska udhar lena hai?', seed, 'hi');
  assert.equal(overdueKhata.intent, 'credit_query');
  assert.equal(overdueKhata.detectedLanguageName, 'Hindi');
  assert.ok((overdueKhata.queryResult?.details?.length || 0) >= 1);

  const lowStock = parseVoiceCommandLocally('Kaun sa saman kam hai?', seed, 'hi');
  assert.equal(lowStock.intent, 'reorder_query');
  assert.equal(lowStock.detectedLanguageName, 'Hindi');

  const riceProd = seed.products.find((p) => p.name.toLowerCase().includes('basmati'))!;
  const discounted = parseVoiceCommandLocally('2 kg Basmati Rice becha cash mein 20 rupaye discount', seed, 'hi');
  assert.equal(discounted.intent, 'record_sale');
  assert.equal(discounted.sale?.cashPaise, riceProd.sellingPricePaise * 2 - 2000);
});

test('resolves short contextual time-period follow-ups cleanly', () => {
  const first = parseVoiceCommandLocally('Aaj kitna profit hua?', seed, 'hi');
  assert.equal(first.intent, 'profit_query');
  assert.equal(first.timePeriod, 'today');

  const followUp = parseVoiceCommandLocally('Aur pichle mahine?', seed, 'hi', {
    lastIntent: first.intent,
    lastTimePeriod: first.timePeriod,
    recentTurns: [],
  });
  assert.equal(followUp.intent, 'profit_query');
  assert.equal(followUp.timePeriod, 'previous_month');
});


