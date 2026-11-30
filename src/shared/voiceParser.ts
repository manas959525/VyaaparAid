import {
  calculateCashInHandPaise,
  calculateGSTInputOutputSummary,
  calculateProfitMetrics,
  calculateTotalReceivablesPaise,
  computeReorderRecommendations,
  computeStockHealth,
  formatINR,
  isSameDayISO,
  sumPaise,
  toPaise,
} from './finance.ts';
import type {
  AppRouteTab,
  Customer,
  LanguagePreference,
  ParsedVoiceIntent,
  ParsedVoiceItem,
  Product,
  StoreState,
  VoiceConversationContext,
  VoiceOutputMode,
  VoiceTimePeriod,
} from './types.ts';

const HINDI_NUMBER_WORDS: Record<string, number> = {
  पाव: 0.25,
  pao: 0.25,
  pav: 0.25,
  आधा: 0.5,
  aadha: 0.5,
  adha: 0.5,
  पौने: 0.75,
  paune: 0.75,
  सवा: 1.25,
  sava: 1.25,
  sawa: 1.25,
  डेढ़: 1.5,
  dedh: 1.5,
  ढाई: 2.5,
  dhai: 2.5,
  एक: 1,
  ek: 1,
  दो: 2,
  do: 2,
  तीन: 3,
  teen: 3,
  चार: 4,
  char: 4,
  पांच: 5,
  पाँच: 5,
  paanch: 5,
  panch: 5,
  छह: 6,
  che: 6,
  chhe: 6,
  सात: 7,
  saat: 7,
  आठ: 8,
  aath: 8,
  नौ: 9,
  nau: 9,
  दस: 10,
  das: 10,
  ग्यारह: 11,
  gyarah: 11,
  बारह: 12,
  barah: 12,
  पंद्रह: 15,
  pandrah: 15,
  बीस: 20,
  bees: 20,
  पच्चीस: 25,
  pachis: 25,
  pachchis: 25,
  तीस: 30,
  tees: 30,
  चालीस: 40,
  chalis: 40,
  पचास: 50,
  pachas: 50,
  साठ: 60,
  saath: 60,
  सत्तर: 70,
  sattar: 70,
  अस्सी: 80,
  assi: 80,
  नब्बे: 90,
  nabbe: 90,
  सौ: 100,
  sau: 100,
  हज़ार: 1000,
  हजार: 1000,
  hazar: 1000,
  hazaar: 1000,
};

export function detectLanguageMeta(text: string): {
  code: LanguagePreference;
  label: string;
} {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (hasDevanagari) return { code: 'hi', label: 'Hindi' };

  const hindiTranslitKeywords =
    /\b(kar do|kardo|karo|batao|bata do|kitna|kitne|kitten|udhar|udhaar|rupaye|rupee|becha|bechi|kilo|chawal|cheeni|chini|dal|aaj|kal|mahine|mahina|pickle|pichle|hafta|hafte|dookan|dukaan|aur|bache|bache hain|hain|hua|hub|hisab|hisaab|galla|galle|dikhao|kholo|mangwana|kiska|kaun|saman|kam|chhoot|jama|wapas)\b/i;
  if (hindiTranslitKeywords.test(text)) {
    return { code: 'hi', label: 'Hindi' };
  }
  return { code: 'en', label: 'English' };
}

export function detectLanguage(text: string): LanguagePreference {
  return detectLanguageMeta(text).code;
}

function resolveResponseLanguage(
  detected: LanguagePreference,
  preferredLanguage: LanguagePreference,
  voiceOutputMode: VoiceOutputMode = 'auto'
): LanguagePreference {
  if (voiceOutputMode === 'hi') return 'hi';
  if (voiceOutputMode === 'en') return 'en';
  return detected || preferredLanguage;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  return dp[n];
}

function normalizeDevanagariDigits(text: string): string {
  return text.replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

function normalizeSpeechText(text: string): string {
  let out = normalizeDevanagariDigits(text);
  // Compound Hindi currency/quantity words before single-number substitution (use whitespace boundaries so Devanagari works cleanly)
  out = out
    .replace(/(^|\s)(?:डेढ़\s*सौ|dedh\s*sau)(?=\s|$)/gi, '$1150')
    .replace(/(^|\s)(?:ढाई\s*सौ|dhai\s*sau)(?=\s|$)/gi, '$1250')
    .replace(/(^|\s)(?:सवा\s*सौ|sava\s*sau|sawa\s*sau)(?=\s|$)/gi, '$1125')
    .replace(/(^|\s)(?:डेढ़\s*हजार|डेढ़\s*हज़ार|dedh\s*haza*r)(?=\s|$)/gi, '$11500')
    .replace(/(^|\s)(?:ढाई\s*हजार|ढाई\s*हज़ार|dhai\s*haza*r)(?=\s|$)/gi, '$12500')
    .replace(/(^|\s)(?:ek\s*sau|एक\s*सौ)(?=\s|$)/gi, '$1100')
    .replace(/(^|\s)(?:do\s*sau|दो\s*सौ)(?=\s|$)/gi, '$1200')
    .replace(/(^|\s)(?:teen\s*sau|तीन\s*सौ)(?=\s|$)/gi, '$1300')
    .replace(/(^|\s)(?:chaar\s*sau|char\s*sau|चार\s*सौ)(?=\s|$)/gi, '$1400')
    .replace(/(^|\s)(?:paanch\s*sau|panch\s*sau|पांच\s*सौ|पाँच\s*सौ)(?=\s|$)/gi, '$1500')
    .replace(/(^|\s)(?:chhe\s*sau|che\s*sau|छह\s*सौ)(?=\s|$)/gi, '$1600')
    .replace(/(^|\s)(?:saat\s*sau|सात\s*सौ)(?=\s|$)/gi, '$1700')
    .replace(/(^|\s)(?:aath\s*sau|आठ\s*सौ)(?=\s|$)/gi, '$1800')
    .replace(/(^|\s)(?:nau\s*sau|नौ\s*सौ)(?=\s|$)/gi, '$1900')
    .replace(/(^|\s)(?:ek\s*haza*r|एक\s*हजार|एक\s*हज़ार|one\s+thousand)(?=\s|$)/gi, '$11000')
    .replace(/(^|\s)(?:do\s*haza*r|दो\s*हजार|दो\s*हज़ार|two\s+thousand)(?=\s|$)/gi, '$12000')
    .replace(/(^|\s)(?:three\s+thousand|teen\s*haza*r|तीन\s*हज़ार)(?=\s|$)/gi, '$13000')
    .replace(/(^|\s)(?:paanch\s*haza*r|panch\s*haza*r|पांच\s*हजार|पाँच\s*हज़ार|five\s+thousand)(?=\s|$)/gi, '$15000')
    .replace(/(^|\s)(?:one\s+hundred)(?=\s|$)/gi, '$1100')
    .replace(/(^|\s)(?:two\s+hundred)(?=\s|$)/gi, '$1200')
    .replace(/(^|\s)(?:three\s+hundred)(?=\s|$)/gi, '$1300')
    .replace(/(^|\s)(?:four\s+hundred)(?=\s|$)/gi, '$1400')
    .replace(/(^|\s)(?:five\s+hundred)(?=\s|$)/gi, '$1500')
    .replace(/(^|\s)(?:six\s+hundred)(?=\s|$)/gi, '$1600')
    .replace(/(^|\s)(?:seven\s+hundred)(?=\s|$)/gi, '$1700')
    .replace(/(^|\s)(?:eight\s+hundred)(?=\s|$)/gi, '$1800')
    .replace(/(^|\s)(?:nine\s+hundred)(?=\s|$)/gi, '$1900');

  // Unit/currency-adjacent English quantity words (prevents false replacement in normal prose)
  const enNumWords: Record<string, number> = {
    quarter: 0.25,
    half: 0.5,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    twelve: 12,
    fifteen: 15,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
  };
  for (const [w, num] of Object.entries(enNumWords)) {
    const rx = new RegExp(
      `(^|\\s)${w}(?=\\s+(?:kg|kgs|kilo|kilos|gram|grams|gm|g|litre|litres|liter|liters|l|ml|packet|packets|pack|packs|pkt|pkts|piece|pieces|pcs|dozen|dozens|darjan|bottle|bottles|bar|bars|rupee|rupees|rupaye|rs)\\b)`,
      'gi'
    );
    out = out.replace(rx, `$1${num}`);
  }

  // Common noisy phonetic ASR & accent corrections across Indian retail speech
  out = out
    .replace(/\bpickle\s+mahine\b/gi, 'pichle mahine')
    .replace(/\bpichhle\s+mahine\b/gi, 'pichle mahine')
    .replace(/\bkitchen\s+ka\s+profit\b/gi, 'kitne ka profit')
    .replace(/\bkitten\s+ka\s+profit\b/gi, 'kitne ka profit')
    .replace(/\bprofit\s+hub\b/gi, 'profit hua')
    .replace(/\bbache\s+hai\b/gi, 'bache hain')
    .replace(/\baudhar\b/gi, 'udhaar')
    .replace(/\budari\b/gi, 'udhaar')
    .replace(/\bkhaata\b/gi, 'khata')
    .replace(/\baata\b/gi, 'atta')
    .replace(/\bshakar\b|\bsakkar\b|\bcheeni\b/gi, 'sugar')
    .replace(/\bnamak\b/gi, 'salt')
    .replace(/\bhaldi\b/gi, 'haldi')
    .replace(/\bdood\b/gi, 'doodh')
    .replace(/\bmagi\b|\bmaggie\b|\bmeggy\b/gi, 'maggi')
    .replace(/\bparley\b/gi, 'parle')
    .replace(/\bforchun\b/gi, 'fortune')
    .replace(/\bashirvad\b|\bashirwaad\b/gi, 'aashirvaad')
    .replace(/\bchai\s*patti\b|\bchay\b/gi, 'tea')
    .replace(/\bnariyal\s*tel\b/gi, 'coconut oil')
    .replace(/\bbhujia\b|\bnamkeen\b/gi, 'bhujia')
    .replace(/\bcash\s*box\b/gi, 'galla');

  for (const [word, num] of Object.entries(HINDI_NUMBER_WORDS)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'gi');
    out = out.replace(regex, `$1${num}`);
  }
  return out;
}

function findMatchingProduct(fragment: string, products: Product[]): Product | undefined {
  const lower = fragment.toLowerCase();
  let best: { product: Product; score: number } | null = null;
  for (const p of products) {
    const names = [p.name.toLowerCase(), ...p.hindiAliases.map((a) => a.toLowerCase())];
    for (const candidate of names) {
      if (candidate.length >= 2 && lower.includes(candidate)) {
        const score = candidate.length;
        if (!best || score > best.score) {
          best = { product: p, score };
        }
      }
    }
  }
  if (best) return best.product;

  const NON_PRODUCT_STOPWORDS = new Set([
    'sale', 'sales', 'cash', 'paid', 'save', 'bill', 'show', 'open', 'view', 'week', 'year',
    'rupee', 'rupees', 'rupaye', 'paise', 'kilo', 'gram', 'grams', 'litre', 'litres', 'liter',
    'packet', 'packets', 'dozen', 'darjan', 'today', 'yesterday', 'month', 'profit', 'stock',
    'order', 'khata', 'udhar', 'udhaar', 'credit', 'discount', 'chhoot', 'jama', 'wapas', 'baki',
    'kitna', 'kitne', 'batao', 'dikhao', 'kholo', 'saman', 'rate', 'price', 'cost', 'expiry',
  ]);

  // Token overlap + Levenshtein phonetic fuzzy match for minor speech spelling drifts
  const tokens = lower
    .replace(/[^a-z0-9\u0900-\u097F\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 5 && !NON_PRODUCT_STOPWORDS.has(t));

  let fuzzyBest: { product: Product; dist: number } | null = null;
  for (const p of products) {
    const candidateWords = [
      ...p.name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/),
      ...p.hindiAliases.map((a) => a.toLowerCase()),
    ].filter((w) => w.length >= 5);

    for (const tok of tokens) {
      if (p.name.toLowerCase().includes(tok)) {
        return p;
      }
      for (const cw of candidateWords) {
        const maxDist = Math.min(tok.length, cw.length) >= 7 ? 2 : 1;
        const d = levenshtein(tok, cw);
        if (d <= maxDist && (!fuzzyBest || d < fuzzyBest.dist)) {
          fuzzyBest = { product: p, dist: d };
        }
      }
    }
  }
  return fuzzyBest?.product;
}

function findMatchingCustomer(text: string, customers: Customer[]): Customer | undefined {
  const lower = text.toLowerCase();
  for (const c of customers) {
    const first = c.name.split(' ')[0].toLowerCase();
    if (lower.includes(c.name.toLowerCase()) || (first.length >= 3 && lower.includes(first))) {
      return c;
    }
    const devMap: Record<string, string[]> = {
      ramesh: ['रमेश'],
      seema: ['सीमा'],
      suresh: ['सुरेश'],
      anita: ['अनीता'],
      vijay: ['विजय'],
      pooja: ['पूजा'],
      mahesh: ['महेश'],
      kavita: ['कविता'],
      rajesh: ['राजेश'],
      sunita: ['सुनीता'],
      arvind: ['अरविंद'],
      priya: ['प्रिया'],
      vikram: ['विक्रम'],
      deepak: ['दीपक'],
      meena: ['मीना'],
      rekha: ['रेखा'],
      harish: ['हरीश'],
    };
    const aliases = devMap[first] || [];
    if (aliases.some((a) => text.includes(a))) {
      return c;
    }
  }

  // Fuzzy first-name fallback (e.g. "Rmesh", "Sima", "Sures")
  const tokens = lower
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4);
  let bestCust: { cust: Customer; dist: number } | null = null;
  for (const c of customers) {
    const first = c.name.split(' ')[0].toLowerCase();
    if (first.length < 4) continue;
    for (const tok of tokens) {
      const d = levenshtein(tok, first);
      if (d <= 1 && (!bestCust || d < bestCust.dist)) {
        bestCust = { cust: c, dist: d };
      }
    }
  }
  return bestCust?.cust;
}

function extractAmounts(normalized: string): number[] {
  const matches = normalized.match(/\d+(?:\.\d{1,2})?/g) || [];
  return matches.map((m) => Number(m)).filter((n) => Number.isFinite(n) && n > 0);
}

function extractQuantityWithUnit(segment: string, productUnit: string): number {
  const unitLower = productUnit.toLowerCase();
  const gramMatch = segment.match(/(\d+(?:\.\d+)?)\s*(?:gm|grams?|ग्राम|g(?=\s|$))/i);
  if (gramMatch && /^kgs?$/i.test(unitLower)) {
    return Math.max(0.05, Math.round((Number(gramMatch[1]) / 1000) * 1000) / 1000);
  }
  const mlMatch = segment.match(/(\d+(?:\.\d+)?)\s*(?:ml|मिली)/i);
  if (mlMatch && /^(?:litres?|liters?|l)$/i.test(unitLower)) {
    return Math.max(0.05, Math.round((Number(mlMatch[1]) / 1000) * 1000) / 1000);
  }
  const dozenMatch = segment.match(/(?:(\d+(?:\.\d+)?)\s*)?(?:dozens?|darjan|दर्जन)/i);
  if (dozenMatch && /^(?:packets?|packs?|pkts?|pieces?|pcs?|bars?|bottles?|units?|sachets?|pouch)/i.test(unitLower)) {
    const count = dozenMatch[1] ? Number(dozenMatch[1]) : 1;
    return Math.max(1, Math.round(count * 12));
  }
  const nums = extractAmounts(segment);
  return nums.length > 0 ? nums[0] : 1;
}

export function detectTimePeriod(norm: string): VoiceTimePeriod {
  if (/pichle mahine|पिछले महीने|last month|previous month|pichla mahina/i.test(norm)) {
    return 'previous_month';
  }
  if (/is mahine|इस महीने|this month|current month|mahine ka|महीने का/i.test(norm)) {
    return 'this_month';
  }
  if (/week|हफ्ते|सप्ताह|hafte|is hafte/i.test(norm)) {
    return 'this_week';
  }
  if (/yesterday|बीते कल|kal\s+(?:kitna|kitni|ka|ki)/i.test(norm)) {
    return 'yesterday';
  }
  return 'today';
}

export function buildTimePeriodFilter(period: VoiceTimePeriod, referenceDate = new Date()): (iso: string) => boolean {
  if (period === 'all') return () => true;
  if (period === 'today') return (ts) => isSameDayISO(ts, referenceDate);
  if (period === 'yesterday') {
    const y = new Date(referenceDate);
    y.setDate(y.getDate() - 1);
    return (ts) => isSameDayISO(ts, y);
  }
  if (period === 'this_week') {
    const cutoff = new Date(referenceDate.getTime() - 7 * 24 * 60 * 60 * 1000);
    return (ts) => new Date(ts) >= cutoff;
  }
  if (period === 'this_month') {
    const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
    return (ts) => new Date(ts) >= start;
  }
  // previous_month
  const startPrev = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);
  const startCurr = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  return (ts) => {
    const d = new Date(ts);
    return d >= startPrev && d < startCurr;
  };
}

function getPeriodLabels(period: VoiceTimePeriod): { en: string; hi: string } {
  switch (period) {
    case 'previous_month':
      return { en: 'Previous Month', hi: 'पिछले महीने' };
    case 'this_month':
      return { en: 'This Month', hi: 'इस महीने' };
    case 'this_week':
      return { en: 'This Week', hi: 'इस हफ्ते' };
    case 'yesterday':
      return { en: 'Yesterday', hi: 'कल' };
    case 'all':
      return { en: 'All Recorded Dates', hi: 'अब तक का पूरा' };
    case 'today':
    default:
      return { en: 'Today', hi: 'आज' };
  }
}

function detectNavigationTarget(norm: string): { tab: AppRouteTab; labelEn: string; labelHi: string } | null {
  if (!/(?:open|show|go to|switch to|view|खोलो|दिखाओ|जाओ|ले चलो|page|screen|tab)/i.test(norm)) {
    return null;
  }
  // Avoid hijacking analytical queries like "show me today's sales" or "show profit"
  if (
    /profit|मुनाफा|कमाई|kitna|kitne|how much|batao|hisab|total|today|yesterday|this week|this month|last month|aaj|kal|बिक्री हुई/i.test(
      norm
    )
  ) {
    return null;
  }
  if (/\b(?:inventory|stock)\b|स्टॉक|सामान/i.test(norm)) return { tab: 'inventory', labelEn: 'Inventory', labelHi: 'इन्वेंटरी' };
  if (/\b(?:khata|udhar|udhaar|customer)\b|खाता|उधार/i.test(norm)) return { tab: 'khata', labelEn: 'Khata', labelHi: 'खाता' };
  if (/\b(?:sales|billing|bill|pos)\b|बिक्री|बिल/i.test(norm)) return { tab: 'sales', labelEn: 'Sales & Billing', labelHi: 'बिक्री' };
  if (/\b(?:cashbook|cash|galla)\b|कैशबुक|गल्ला/i.test(norm)) return { tab: 'cashbook', labelEn: 'Cashbook', labelHi: 'कैशबुक' };
  if (/\b(?:purchase|purchases|po)\b|खरीद/i.test(norm)) return { tab: 'purchases', labelEn: 'Purchases', labelHi: 'खरीद' };
  if (/\b(?:marketplace|supplier|suppliers)\b|बाजार|सप्लायर/i.test(norm)) return { tab: 'marketplace', labelEn: 'Marketplace', labelHi: 'सप्लायर मार्केटप्लेस' };
  if (/\b(?:report|reports|analytics|p&l)\b|रिपोर्ट/i.test(norm)) return { tab: 'reports', labelEn: 'Reports & P&L', labelHi: 'रिपोर्ट्स' };
  if (/\b(?:reminder|reminders)\b|रिमाइंडर/i.test(norm)) return { tab: 'reminders', labelEn: 'Reminders', labelHi: 'रिमाइंडर्स' };
  if (/\b(?:tax|gst|itc)\b|टैक्स|जीएसटी/i.test(norm)) return { tab: 'tax', labelEn: 'GST Tax Records', labelHi: 'जीएसटी टैक्स' };
  if (/\b(?:daily log|log|activity)\b|दैनिक लॉग/i.test(norm)) return { tab: 'daily_log', labelEn: 'Daily Log', labelHi: 'दैनिक लॉग' };
  if (/\b(?:growth|marketing)\b|ग्रोथ/i.test(norm)) return { tab: 'growth', labelEn: 'Growth & Marketing', labelHi: 'ग्रोथ' };
  if (/\b(?:settings|profile)\b|सेटिंग्स/i.test(norm)) return { tab: 'settings', labelEn: 'Settings', labelHi: 'सेटिंग्स' };
  if (/\b(?:home|dashboard)\b|होम|डैशबोर्ड/i.test(norm)) return { tab: 'home', labelEn: 'Dashboard', labelHi: 'डैशबोर्ड' };
  return null;
}

/**
 * Deterministic Hindi/English parser used for instant offline parsing,
 * context-aware follow-up resolution, and guardrail financial calculations.
 */
export function parseVoiceCommandLocally(
  rawTranscript: string,
  state: StoreState,
  preferredLanguage: LanguagePreference = 'hi',
  context?: VoiceConversationContext,
  voiceOutputMode: VoiceOutputMode = 'auto'
): ParsedVoiceIntent {
  const transcript = rawTranscript.trim();
  const langMeta = detectLanguageMeta(transcript);
  const lang = resolveResponseLanguage(langMeta.code, preferredLanguage, voiceOutputMode);
  const detectedLanguage: LanguagePreference = lang;
  const norm = normalizeSpeechText(transcript);
  const lower = norm.toLowerCase();

  // 0a. Resolve pending clarification draft cleanly from short follow-up replies ("UPI se aaye", "Cash mila", "Ramesh ke udhar mein")
  if (context?.pendingDraft && context.pendingDraft.needsClarification) {
    const draft = structuredClone(context.pendingDraft);
    const isShortFollowUp = norm.split(/\s+/).length <= 10;

    if (draft.sale && isShortFollowUp) {
      const amt = draft.sale.totalPaise || 0;
      const cust = findMatchingCustomer(norm, state.customers);
      const isUpi = /\b(?:upi|gpay|phonepe|paytm|online)\b|यूपीआई|ऑनलाइन/i.test(norm);
      const isCash = /\b(?:cash)\b|नकद|कैश/i.test(norm);
      const isCredit = /\b(?:udhar|udhaar|credit|khata|khate)\b|उधार|खाते/i.test(norm) || Boolean(cust);

      if (isUpi || isCash || isCredit) {
        draft.intent = 'record_sale';
        draft.needsClarification = false;
        draft.clarificationQuestion = undefined;
        draft.detectedLanguage = detectedLanguage;
        draft.detectedLanguageName = langMeta.label;
        draft.confidence = 0.96;
        draft.sale.paymentMethod = isUpi ? 'upi' : isCredit ? 'credit' : 'cash';
        draft.sale.cashPaise = !isUpi && !isCredit ? amt : 0;
        draft.sale.upiPaise = isUpi ? amt : 0;
        draft.sale.creditPaise = isCredit ? amt : 0;
        if (cust) {
          draft.sale.customerName = cust.name;
          draft.contextUpdate = { ...(draft.contextUpdate || {}), customerId: cust.id, customerName: cust.name };
        }
        const modeLabel = isUpi ? 'UPI' : isCredit ? `Credit (${cust?.name || 'Customer'})` : 'Cash';
        draft.summaryTitle = `Confirm ${modeLabel} Sale (${formatINR(amt)})`;
        draft.spokenResponse =
          lang === 'en'
            ? `Got it — ${formatINR(amt)} recorded via ${modeLabel}. Confirm to save?`
            : `समझ गया — ${formatINR(amt)} की बिक्री ${isUpi ? 'यूपीआई' : isCredit ? `${cust?.name || 'ग्राहक'} के उधार` : 'नकद'} में तैयार है। पुष्टि करें?`;
        return draft;
      }
    }

    if (draft.credit && !draft.credit.customerId && isShortFollowUp) {
      const cust = findMatchingCustomer(norm, state.customers);
      if (cust) {
        const amt = draft.credit.amountPaise || 0;
        draft.intent = draft.intent === 'credit_repayment' ? 'credit_repayment' : 'credit_given';
        draft.needsClarification = false;
        draft.clarificationQuestion = undefined;
        draft.detectedLanguage = detectedLanguage;
        draft.detectedLanguageName = langMeta.label;
        draft.confidence = 0.95;
        draft.credit.customerId = cust.id;
        draft.credit.customerName = cust.name;
        draft.credit.outstandingAfterPaise =
          draft.intent === 'credit_repayment'
            ? Math.max(0, cust.balancePaise - amt)
            : cust.balancePaise + amt;
        draft.summaryTitle = `Khata Entry — ${cust.name}`;
        draft.contextUpdate = { customerId: cust.id, customerName: cust.name };
        draft.spokenResponse =
          lang === 'en'
            ? `Prepared ${formatINR(amt)} entry for ${cust.name}. Confirm to save?`
            : `${cust.name} के खाते में ${formatINR(amt)} दर्ज करने के लिए तैयार है। पुष्टि करें?`;
        return draft;
      }
    }
  }

  // 0b. Contextual short time-period follow-up ("Aur pichle mahine?" / "What about yesterday?")
  if (
    context?.lastIntent &&
    (context.lastIntent === 'profit_query' || context.lastIntent === 'revenue_query') &&
    norm.split(/\s+/).length <= 6 &&
    /(?:pichle mahine|पिछले महीने|last month|is mahine|this month|yesterday|बीते कल|is week|this week|hafte)/i.test(norm)
  ) {
    const period = detectTimePeriod(norm);
    const labels = getPeriodLabels(period);
    const metrics = calculateProfitMetrics(state.sales, state.expenses, buildTimePeriodFilter(period));
    const isRev = context.lastIntent === 'revenue_query';
    const valPaise = isRev ? metrics.revenuePaise : metrics.netOperatingProfitPaise;
    return {
      intent: context.lastIntent,
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Follow-up ${isRev ? 'sales' : 'profit'} check for ${labels.en.toLowerCase()}`,
      timePeriod: period,
      confidence: 0.94,
      needsClarification: false,
      summaryTitle: `${labels.en} ${isRev ? 'Sales' : 'Profit'} Summary`,
      spokenResponse:
        lang === 'en'
          ? `${labels.en}, ${isRev ? 'total sales were' : 'net operating profit was'} ${formatINR(valPaise)} across ${metrics.saleCount} bills.`
          : `${labels.hi} कुल ${metrics.saleCount} बिक्री पर ${isRev ? 'बिक्री' : 'शुद्ध मुनाफ़ा'} ${formatINR(valPaise)} रहा।`,
      contextUpdate: { timePeriod: period },
      queryResult: {
        headline: `${labels.en} ${isRev ? 'Sales' : 'Net Profit'}`,
        valueText: formatINR(valPaise),
        dateRangeLabel: labels.en,
        suggestedTab: isRev ? 'sales' : 'reports',
        details: [
          `Revenue: ${formatINR(metrics.revenuePaise)} (${metrics.saleCount} bills)`,
          `Gross Profit: ${formatINR(metrics.grossProfitPaise)} (${metrics.grossMarginPercent}%)`,
        ],
      },
    };
  }

  // 0. Navigation ("Open inventory", "Khata dikhao", "GST screen kholo")
  const navTarget = detectNavigationTarget(norm);
  if (navTarget) {
    return {
      intent: 'navigate',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Open ${navTarget.labelEn} screen`,
      confidence: 0.94,
      needsClarification: false,
      summaryTitle: `Open ${navTarget.labelEn}`,
      spokenResponse:
        lang === 'en'
          ? `Opening ${navTarget.labelEn} for you.`
          : `आपके लिए ${navTarget.labelHi} स्क्रीन खोल रहा हूँ।`,
      targetTab: navTarget.tab,
      queryResult: {
        headline: navTarget.labelEn,
        valueText: 'Screen Opened',
        suggestedTab: navTarget.tab,
        details: [`Switched directly to ${navTarget.labelEn}.`],
      },
    };
  }

  // 1. Daily activity summary ("आज दुकान में क्या-क्या हुआ?" / "Aaj ka poora hisab bata do")
  if (
    /क्या[- ]?क्या हुआ|what happened today|daily summary|aaj.*kya hua|today.*activity|poora hisab|पूरा हिसाब|pura hisab|complete summary/i.test(
      norm
    )
  ) {
    const todayLogs = state.activityLogs.filter((l) => isSameDayISO(l.timestamp));
    const todayProfit = calculateProfitMetrics(state.sales, state.expenses, (ts) => isSameDayISO(ts));
    const cashInHand = calculateCashInHandPaise(state);
    const totalReceivables = calculateTotalReceivablesPaise(state.customers);
    const summaryLines = todayLogs.slice(0, 4).map((l) => l.description);
    const spoken =
      lang === 'en'
        ? `Today's summary: ${todayProfit.saleCount} sales totaling ${formatINR(todayProfit.revenuePaise)}, net profit ${formatINR(todayProfit.netOperatingProfitPaise)}, and cash in galla ${formatINR(cashInHand)}.`
        : `आज का पूरा हिसाब: ${todayProfit.saleCount} बिक्री से ${formatINR(todayProfit.revenuePaise)} की कमाई, शुद्ध मुनाफ़ा ${formatINR(todayProfit.netOperatingProfitPaise)}, और गल्ले में नकद ${formatINR(cashInHand)} है।`;

    return {
      intent: 'daily_summary',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: "Summarize today's complete shop accounts",
      timePeriod: 'today',
      confidence: 0.96,
      needsClarification: false,
      summaryTitle: 'Daily Shop Account Summary',
      spokenResponse: spoken,
      queryResult: {
        headline: `Today's Sales & Accounts (${todayLogs.length} entries)`,
        valueText: formatINR(todayProfit.revenuePaise),
        dateRangeLabel: 'Today',
        suggestedTab: 'daily_log',
        details: [
          `Net Profit: ${formatINR(todayProfit.netOperatingProfitPaise)} · Cash in Hand: ${formatINR(cashInHand)}`,
          `Total Customer Udhar: ${formatINR(totalReceivables)}`,
          ...(summaryLines.length > 0 ? summaryLines : ['No transactions recorded yet today.']),
        ],
      },
    };
  }

  // 1b. Expiring Soon / Damaged Stock Query ("Kaun sa saman expire hone wala hai?" / "Expiring items?")
  if (/(?:expir|एक्सपायर|खराब होने|expiry)/i.test(norm) && !/remove|कम कर|घटा|damaged/i.test(norm)) {
    const expiring = state.products
      .filter((p) => p.quantity > 0 && computeStockHealth(p) === 'expiring_soon')
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    const top = expiring[0];
    return {
      intent: 'expiry_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: 'Check products expiring within 21 days',
      confidence: 0.95,
      needsClarification: false,
      summaryTitle: 'Expiring Stock Alert',
      spokenResponse:
        expiring.length === 0
          ? lang === 'en'
            ? 'No stocked items are expiring within the next 21 days.'
            : 'अगले 21 दिनों में कोई भी सामान एक्सपायर नहीं होने वाला है।'
          : lang === 'en'
            ? `${expiring.length} items are expiring soon, starting with ${top.name} on ${top.expiryDate}.`
            : `${expiring.length} सामान जल्द एक्सपायर होने वाले हैं, सबसे पहले ${top.name} (${top.expiryDate})।`,
      queryResult: {
        headline: `${expiring.length} Item${expiring.length === 1 ? '' : 's'} Expiring Soon`,
        valueText: top ? top.name : 'All Fresh',
        suggestedTab: 'inventory',
        details:
          expiring.length > 0
            ? expiring.slice(0, 5).map((p) => `${p.name}: ${p.quantity} ${p.unit} (Exp: ${p.expiryDate})`)
            : ['All products have safe shelf life beyond 21 days.'],
      },
    };
  }

  // 1c. Product Price / Rate Lookup ("Maggi ka rate kya hai?" / "Basmati rice kitne ka hai?" / "Sugar price")
  if (
    /(?:rate|bhav|भाव|price|mrp|kitne ka|kitne ki|कितने का|कितने की|दाम|cost)/i.test(norm) &&
    !/profit|मुनाफा|कमाई|sale|बिक्री|expense|खर्च|bech|बेचा|बेची|sold/i.test(norm)
  ) {
    const product =
      findMatchingProduct(norm, state.products) ||
      (context?.lastProductId ? state.products.find((p) => p.id === context.lastProductId) : undefined);
    if (product) {
      const marginPct =
        product.sellingPricePaise > 0
          ? Math.round(((product.sellingPricePaise - product.purchasePricePaise) / product.sellingPricePaise) * 100)
          : 0;
      return {
        intent: 'price_query',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `Check selling rate and margin for ${product.name}`,
        confidence: 0.95,
        needsClarification: false,
        summaryTitle: `Rate Check — ${product.name}`,
        spokenResponse:
          lang === 'en'
            ? `${product.name} sells at ${formatINR(product.sellingPricePaise)} per ${product.unit} with ${product.quantity} ${product.unit} in stock.`
            : `${product.name} का बिक्री भाव ${formatINR(product.sellingPricePaise)} प्रति ${product.unit} है, और स्टॉक में ${product.quantity} ${product.unit} उपलब्ध हैं।`,
        contextUpdate: { productId: product.id, productName: product.name },
        queryResult: {
          headline: `${product.name} Rate`,
          valueText: `${formatINR(product.sellingPricePaise)} / ${product.unit}`,
          suggestedTab: 'inventory',
          details: [
            `Cost Price: ${formatINR(product.purchasePricePaise)} · Margin: ${marginPct}%`,
            `GST Slab: ${product.gstRatePercent}% · Current Stock: ${product.quantity} ${product.unit}`,
          ],
        },
      };
    }
  }

  // 2. Product stock availability check ("Mere stock mein kitne Maggi packets bache hain?" / "Maggi ke kitne packet hain?")
  if (
    /(?:kitne|kitna|kitni|कितने|कितना|कितनी|how many|available|check stock|stock check|bache|बचे|बची|bacha)/i.test(norm) &&
    !/profit|मुनाफा|कमाई|kamai|munafa|udhar|उधार|cash|नकद|upi|यूपीआई|बिक्री|sale/i.test(norm)
  ) {
    const product =
      findMatchingProduct(norm, state.products) ||
      (context?.lastProductId ? state.products.find((p) => p.id === context.lastProductId) : undefined);

    if (product) {
      const health = computeStockHealth(product);
      const spoken =
        lang === 'en'
          ? `You currently have ${product.quantity} ${product.unit} of ${product.name} in stock.`
          : `आपके स्टॉक में अभी ${product.name} के ${product.quantity} ${product.unit} बचे हैं।`;

      return {
        intent: 'stock_query',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `Check available stock for ${product.name}`,
        confidence: 0.95,
        needsClarification: false,
        summaryTitle: `Stock Check — ${product.name}`,
        spokenResponse: spoken,
        contextUpdate: {
          productId: product.id,
          productName: product.name,
        },
        queryResult: {
          headline: `${product.name} Available Stock`,
          valueText: `${product.quantity} ${product.unit}`,
          suggestedTab: 'inventory',
          details: [
            `Selling Price: ${formatINR(product.sellingPricePaise)} / ${product.unit}`,
            `Minimum Threshold: ${product.minStockLevel} ${product.unit} (${health.replace('_', ' ')})`,
            `Supplier: ${product.supplierName}`,
          ],
        },
      };
    }
  }

  // 3. Online / UPI payment totals ("View online payment totals", "Aaj UPI se kitna paisa aaya?")
  if (
    /(?:upi|online payment|online total|यूपीआई|ऑनलाइन पेमेंट|gpay|phonepe|paytm)/i.test(norm) &&
    /(?:total|kitna|kitne|कितना|कितने|how much|batao|show|check|view|आए|aaye|aaya)/i.test(norm) &&
    extractAmounts(norm).length === 0 &&
    !/बिक्री हुई|बेचा|बेची|sold/i.test(norm)
  ) {
    const period = detectTimePeriod(norm);
    const labels = getPeriodLabels(period);
    const metrics = calculateProfitMetrics(state.sales, state.expenses, buildTimePeriodFilter(period));
    const digitalTotal = metrics.upiSalesPaise + metrics.cardSalesPaise + metrics.bankSalesPaise;

    return {
      intent: 'online_payment_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Check ${labels.en.toLowerCase()} digital/UPI payment collections`,
      timePeriod: period,
      confidence: 0.94,
      needsClarification: false,
      summaryTitle: `Online & UPI Payments (${labels.en})`,
      spokenResponse:
        lang === 'en'
          ? `${labels.en}, you received ${formatINR(digitalTotal)} in online payments (${formatINR(metrics.upiSalesPaise)} via UPI).`
          : `${labels.hi} ऑनलाइन पेमेंट से कुल ${formatINR(digitalTotal)} आए हैं, जिसमें ${formatINR(metrics.upiSalesPaise)} यूपीआई से मिले।`,
      queryResult: {
        headline: `${labels.en} Digital Collections`,
        valueText: formatINR(digitalTotal),
        dateRangeLabel: labels.en,
        suggestedTab: 'sales',
        details: [
          `UPI: ${formatINR(metrics.upiSalesPaise)}`,
          `Card: ${formatINR(metrics.cardSalesPaise)} · Bank Transfer: ${formatINR(metrics.bankSalesPaise)}`,
          `Cash Sales: ${formatINR(metrics.cashSalesPaise)}`,
        ],
      },
    };
  }

  // 4b. GST Tax summary ("Is mahine ka GST kitna banta hai?" / "Check GST ITC")
  if (/(?:gst|tax|itc|जीएसटी|टैक्स)/i.test(norm) && /(?:kitna|how much|summary|batao|check|total|payable|show)/i.test(norm)) {
    const gst = calculateGSTInputOutputSummary(state.taxRecords);
    return {
      intent: 'gst_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: 'Check GST Output tax, Input ITC, and net GST payable',
      confidence: 0.95,
      needsClarification: false,
      summaryTitle: 'GST Output & Input ITC Summary',
      spokenResponse:
        lang === 'en'
          ? `Your output GST is ${formatINR(gst.outputTaxPaise)}, input tax credit is ${formatINR(gst.inputItcPaise)}, and net GST payable is ${formatINR(gst.netPayablePaise)}.`
          : `आपका कुल आउटपुट जीएसटी ${formatINR(gst.outputTaxPaise)}, इनपुट क्रेडिट ${formatINR(gst.inputItcPaise)}, और देय जीएसटी ${formatINR(gst.netPayablePaise)} है।`,
      queryResult: {
        headline: 'Net GST Payable',
        valueText: formatINR(gst.netPayablePaise),
        suggestedTab: 'tax',
        details: [
          `Output GST: ${formatINR(gst.outputTaxPaise)}`,
          `Input ITC: ${formatINR(gst.inputItcPaise)}`,
          `Taxable Sales: ${formatINR(gst.salesTaxablePaise)} · Purchases: ${formatINR(gst.purchaseTaxablePaise)}`,
        ],
      },
    };
  }

  // 4c. Cash Drawer Movement ("Galle se 500 rupaye nikale" / "Galle mein 2000 jama kiye")
  if (
    /(?:galle se|galle mein|गल्ले से|गल्ले में|drawer|cashbook|कैश)/i.test(norm) &&
    /(?:nikale|nikala|withdraw|withdrawal|निकाले|निकाला|daale|daala|jama|deposit|डाले|जमा)/i.test(norm)
  ) {
    const amounts = extractAmounts(norm);
    const isWithdrawal = /nikale|nikala|withdraw|withdrawal|निकाले|निकाला/i.test(norm);
    if (amounts.length > 0) {
      const amountPaise = toPaise(amounts[0]);
      return {
        intent: 'cash_movement',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `${isWithdrawal ? 'Withdraw' : 'Deposit'} ${formatINR(amountPaise)} ${isWithdrawal ? 'from' : 'into'} cash drawer`,
        confidence: 0.94,
        needsClarification: false,
        summaryTitle: isWithdrawal ? 'Cash Drawer Withdrawal' : 'Cash Drawer Deposit',
        spokenResponse:
          lang === 'en'
            ? `Prepared ${isWithdrawal ? 'withdrawal' : 'deposit'} of ${formatINR(amountPaise)} ${isWithdrawal ? 'from' : 'into'} the galla. Confirm to record?`
            : `गल्ले ${isWithdrawal ? 'से' : 'में'} ${formatINR(amountPaise)} ${isWithdrawal ? 'निकालने' : 'जमा करने'} के लिए तैयार है। क्या मैं दर्ज कर दूँ?`,
        cashMovement: {
          type: isWithdrawal ? 'withdrawal' : 'deposit',
          amountPaise,
          description: transcript,
        },
      };
    }
  }

  // 4. Cash balance query ("Check cash balance", "Galle mein kitna cash hai?")
  if (
    /(?:cash balance|cash in hand|kitna cash|galle mein|गल्ले में|गल्ला कितना|नकद कितना|how much cash)/i.test(norm) &&
    !/closing|बंद|close|nikale|निकाले|daale|डाले|jama|जमा|deposit|withdraw/i.test(norm)
  ) {
    const cashPaise = calculateCashInHandPaise(state);
    return {
      intent: 'cash_balance_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: 'Check current cash balance in shop drawer',
      confidence: 0.95,
      needsClarification: false,
      summaryTitle: 'Cash in Galla (Drawer Balance)',
      spokenResponse:
        lang === 'en'
          ? `Your current verified cash balance in the drawer is ${formatINR(cashPaise)}.`
          : `आपके गल्ले में अभी कुल नकद ${formatINR(cashPaise)} है।`,
      queryResult: {
        headline: 'Verified Cash in Hand',
        valueText: formatINR(cashPaise),
        suggestedTab: 'cashbook',
        details: [`Opening cash + cash sales + cash receipts − cash expenses/withdrawals.`],
      },
    };
  }

  // 5. Reorder recommendations ("Suggest stock to reorder", "Kaun sa saman kam hai?", "Kya mangwana hai?")
  if (
    /reorder|mangwana|मंगवाना|कम स्टॉक|low stock|out of stock|खत्म हो रहा|saman kam|सामान कम|khatam ho|what should i order|low in stock/i.test(
      norm
    )
  ) {
    const reorders = computeReorderRecommendations(state.products, state.sales);
    const topNames = reorders.slice(0, 3).map((r) => `${r.productName} (+${r.suggestedOrderQty} ${r.unit})`);
    return {
      intent: 'reorder_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: 'Suggest low-stock products to reorder from suppliers',
      confidence: 0.94,
      needsClarification: false,
      summaryTitle: 'Smart Stock Reorder Suggestions',
      spokenResponse:
        reorders.length === 0
          ? lang === 'en'
            ? 'All inventory items are currently above healthy minimum stock levels.'
            : 'फिलहाल दुकान का सारा स्टॉक पर्याप्त है, कोई सामान तुरंत मंगवाने की ज़रूरत नहीं है।'
          : lang === 'en'
            ? `${reorders.length} items need reordering, starting with ${topNames.join(', ')}.`
            : `${reorders.length} सामान कम हैं जिन्हें मंगवाना चाहिए, जैसे ${topNames.join(', ')}।`,
      queryResult: {
        headline: `${reorders.length} Item${reorders.length === 1 ? '' : 's'} to Reorder`,
        valueText: reorders[0] ? reorders[0].productName : 'Stock Healthy',
        suggestedTab: 'inventory',
        details:
          reorders.length > 0
            ? reorders.slice(0, 4).map((r) => `${r.productName}: ${r.currentQuantity} left · order +${r.suggestedOrderQty} ${r.unit}`)
            : ['All products are above minimum threshold.'],
      },
    };
  }

  // 6. Profit / Top Product / Sales Revenue queries
  if (/profit|मुनाफा|मुनाफ़ा|कमाई|kamai|munafa|फायदा|fayda/i.test(norm)) {
    const isTopProduct = /सबसे ज्यादा|top product|best selling|sabse zyada|highest/i.test(norm);
    const period = detectTimePeriod(norm);
    const labels = getPeriodLabels(period);

    if (isTopProduct) {
      const filterFn = period === 'today' ? undefined : buildTimePeriodFilter(period);
      const profitByProduct = new Map<string, { name: string; profitPaise: number; revenuePaise: number }>();
      for (const s of state.sales) {
        if (s.isReversed) continue;
        if (filterFn && !filterFn(s.timestamp)) continue;
        for (const item of s.items) {
          const cur = profitByProduct.get(item.productId) || {
            name: item.productName,
            profitPaise: 0,
            revenuePaise: 0,
          };
          cur.profitPaise += item.lineTotalPaise - item.cogsPaise;
          cur.revenuePaise += item.lineTotalPaise;
          profitByProduct.set(item.productId, cur);
        }
      }
      const sorted = Array.from(profitByProduct.values()).sort((a, b) => b.profitPaise - a.profitPaise);
      const top = sorted[0];
      const spoken = top
        ? lang === 'en'
          ? `Your highest profit product is ${top.name} with ${formatINR(top.profitPaise)} gross profit.`
          : `सबसे ज्यादा कमाई ${top.name} से हुई है, कुल मुनाफ़ा ${formatINR(top.profitPaise)} रहा।`
        : lang === 'en'
          ? 'No sales data recorded yet for this period.'
          : 'इस अवधि में अभी कोई बिक्री दर्ज नहीं है।';
      return {
        intent: 'top_product_query',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: 'Find top profit-generating product',
        timePeriod: period,
        confidence: 0.94,
        needsClarification: false,
        summaryTitle: 'Top Profitable Product',
        spokenResponse: spoken,
        queryResult: {
          headline: top ? top.name : 'No data',
          valueText: top ? formatINR(top.profitPaise) : '₹0',
          dateRangeLabel: labels.en,
          suggestedTab: 'reports',
          details: sorted.slice(0, 3).map((p) => `${p.name}: ${formatINR(p.profitPaise)} profit`),
        },
      };
    }

    const metrics = calculateProfitMetrics(state.sales, state.expenses, buildTimePeriodFilter(period));
    const spoken =
      lang === 'en'
        ? `${labels.en}'s net operating profit is ${formatINR(metrics.netOperatingProfitPaise)} on ${formatINR(metrics.revenuePaise)} revenue.`
        : `${labels.hi} कुल बिक्री ${formatINR(metrics.revenuePaise)} और शुद्ध मुनाफ़ा ${formatINR(metrics.netOperatingProfitPaise)} है।`;

    return {
      intent: 'profit_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Calculate ${labels.en.toLowerCase()} net operating profit`,
      timePeriod: period,
      confidence: 0.95,
      needsClarification: false,
      summaryTitle: `${labels.en} Profit Summary`,
      spokenResponse: spoken,
      contextUpdate: { timePeriod: period },
      queryResult: {
        headline: `${labels.en} Net Operating Profit`,
        valueText: formatINR(metrics.netOperatingProfitPaise),
        dateRangeLabel: labels.en,
        suggestedTab: 'reports',
        details: [
          `Revenue: ${formatINR(metrics.revenuePaise)} (${metrics.saleCount} bills)`,
          `Gross Profit: ${formatINR(metrics.grossProfitPaise)} (${metrics.grossMarginPercent}%)`,
          `Operating Expenses: ${formatINR(metrics.expensesPaise)}`,
        ],
      },
    };
  }

  // 7. Revenue / Sales check ("Show me today's sales", "Aaj kitni bikri hui?")
  if (
    /(?:today'?s?\s+sales|show.*sales|total\s+sales|kitni\s+bikri|कितनी बिक्री|बिक्री बताओ|bikri batao|aaj ki bikri)/i.test(
      norm
    )
  ) {
    const period = detectTimePeriod(norm);
    const labels = getPeriodLabels(period);
    const metrics = calculateProfitMetrics(state.sales, state.expenses, buildTimePeriodFilter(period));
    return {
      intent: 'revenue_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Check ${labels.en.toLowerCase()} total sales`,
      timePeriod: period,
      confidence: 0.95,
      needsClarification: false,
      summaryTitle: `${labels.en} Sales Summary`,
      spokenResponse:
        lang === 'en'
          ? `${labels.en}, you recorded ${metrics.saleCount} sales totaling ${formatINR(metrics.revenuePaise)}.`
          : `${labels.hi} कुल ${metrics.saleCount} बिक्री से ${formatINR(metrics.revenuePaise)} की आमदनी हुई है।`,
      contextUpdate: { timePeriod: period },
      queryResult: {
        headline: `${labels.en} Total Sales`,
        valueText: formatINR(metrics.revenuePaise),
        dateRangeLabel: labels.en,
        suggestedTab: 'sales',
        details: [
          `Cash: ${formatINR(metrics.cashSalesPaise)} · UPI: ${formatINR(metrics.upiSalesPaise)}`,
          `Customer Udhar Sales: ${formatINR(metrics.creditSalesPaise)}`,
          `Average Bill Value: ${formatINR(metrics.averageOrderValuePaise)}`,
        ],
      },
    };
  }

  // 8. Outstanding credit query ("सीमा का कितना उधार बाकी है?" / "Aaj kiska udhar lena hai?" / "Kal kitna udhaar diya tha?")
  if (
    (/कितना उधार|बाकी है|baki hai|lena hai|who owes|overdue khata|how much.*owe|outstanding|khata balance|kitna udhaar|kiska udhar|उधार दिया था/i.test(
      norm
    ) &&
      !/उधार दिया(?!\s*था)|उधार दिए|उधार record|credit given/i.test(norm))
  ) {
    const customer = findMatchingCustomer(norm, state.customers);
    if (customer) {
      const spoken =
        lang === 'en'
          ? `${customer.name} has an outstanding khata balance of ${formatINR(customer.balancePaise)}.`
          : `${customer.name} का ${formatINR(customer.balancePaise)} उधार बाकी है।`;
      return {
        intent: 'credit_query',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `Check khata balance for ${customer.name}`,
        confidence: 0.95,
        needsClarification: false,
        summaryTitle: `Khata Balance — ${customer.name}`,
        spokenResponse: spoken,
        contextUpdate: {
          customerId: customer.id,
          customerName: customer.name,
        },
        queryResult: {
          headline: `${customer.name} Outstanding`,
          valueText: formatINR(customer.balancePaise),
          suggestedTab: 'khata',
          details: [
            `Credit limit: ${formatINR(customer.creditLimitPaise)}`,
            customer.dueDate ? `Due date: ${customer.dueDate}` : 'No overdue date set',
          ],
        },
      };
    }

    const period = /yesterday|कल|kal/i.test(norm) ? 'yesterday' : 'all';
    if (period === 'yesterday') {
      const yFilter = buildTimePeriodFilter('yesterday');
      const yCredits = state.creditEntries.filter((c) => c.type === 'credit_given' && yFilter(c.timestamp));
      const yTotal = sumPaise(yCredits.map((c) => c.amountPaise));
      return {
        intent: 'credit_query',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: 'Check how much customer credit was given yesterday',
        timePeriod: 'yesterday',
        confidence: 0.92,
        needsClarification: false,
        summaryTitle: "Yesterday's Credit Given",
        spokenResponse:
          lang === 'en'
            ? `Yesterday you gave ${formatINR(yTotal)} in customer credit across ${yCredits.length} entries.`
            : `कल आपने ${yCredits.length} ग्राहकों को कुल ${formatINR(yTotal)} का उधार दिया था।`,
        queryResult: {
          headline: "Yesterday's Udhar Given",
          valueText: formatINR(yTotal),
          dateRangeLabel: 'Yesterday',
          suggestedTab: 'khata',
          details:
            yCredits.length > 0
              ? yCredits.slice(0, 4).map((c) => `${c.customerName}: ${formatINR(c.amountPaise)}`)
              : ['No new credit entries recorded yesterday.'],
        },
      };
    }

    const debtors = state.customers
      .filter((c) => c.balancePaise > 0)
      .sort((a, b) => b.balancePaise - a.balancePaise);
    const totalReceivables = calculateTotalReceivablesPaise(state.customers);
    const topDebtor = debtors[0];
    const spoken =
      lang === 'en'
        ? topDebtor
          ? `Total customer khata receivable is ${formatINR(totalReceivables)}, led by ${topDebtor.name} at ${formatINR(topDebtor.balancePaise)}.`
          : 'No customers currently have pending udhar balances.'
        : topDebtor
          ? `ग्राहकों से कुल ${formatINR(totalReceivables)} उधार लेना बाकी है, सबसे ज्यादा ${topDebtor.name} पर ${formatINR(topDebtor.balancePaise)} बकाया है।`
          : 'फिलहाल किसी ग्राहक पर उधार बकाया नहीं है।';
    return {
      intent: 'credit_query',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: 'Check outstanding customer khata receivables',
      confidence: 0.93,
      needsClarification: false,
      summaryTitle: 'Outstanding Customer Khata',
      spokenResponse: spoken,
      queryResult: {
        headline: 'Total Customer Receivables',
        valueText: formatINR(totalReceivables),
        suggestedTab: 'khata',
        details:
          debtors.length > 0
            ? debtors.slice(0, 4).map((c) => `${c.name}: ${formatINR(c.balancePaise)}${c.dueDate ? ` (Due ${c.dueDate})` : ''}`)
            : ['All customer khata accounts are settled.'],
      },
    };
  }

  // 9. Cash closing ("आज का cash closing कर दो")
  if (/cash closing|कैश क्लोजिंग|गल्ला बंद|day close|close cash/i.test(norm)) {
    const expectedCashPaise = calculateCashInHandPaise(state);
    return {
      intent: 'cash_closing',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: 'Start end-of-day cash drawer closing',
      confidence: 0.96,
      needsClarification: false,
      summaryTitle: 'End-of-Day Cash Closing',
      spokenResponse:
        lang === 'en'
          ? `Expected cash in drawer is ${formatINR(expectedCashPaise)}. Please enter the actual counted cash to complete closing.`
          : `गल्ले में अपेक्षित नकद ${formatINR(expectedCashPaise)} है। कृपया गिने हुए नकद की पुष्टि करें।`,
      queryResult: {
        headline: 'Expected Cash in Hand',
        valueText: formatINR(expectedCashPaise),
        suggestedTab: 'cashbook',
        details: ['Review cash sales and cash expenses before closing.'],
      },
    };
  }

  // 10. Reminder creation ("कल सुबह 10 बजे supplier को payment की reminder देना")
  if (/reminder|याद दिलाना|रिमाइंडर|remind/i.test(norm)) {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const isTomorrow = /कल|tomorrow|kal/i.test(norm);
    const targetDate = isTomorrow ? tomorrow : new Date(Date.now() + 4 * 60 * 60 * 1000);
    const hourMatch = norm.match(/(\d{1,2})\s*(?:बजे|am|pm|:00)?/i);
    if (hourMatch) {
      let hr = Number(hourMatch[1]);
      if (/शाम|evening|pm/i.test(norm) && hr < 12) hr += 12;
      targetDate.setHours(hr, 0, 0, 0);
    }
    const isSupplier = /supplier|सप्लायर|distributor/i.test(norm);
    const amounts = extractAmounts(norm).filter((n) => n >= 50);
    const amountPaise = amounts.length > 0 ? toPaise(amounts[0]) : undefined;
    const customer = findMatchingCustomer(norm, state.customers);

    const title = isSupplier
      ? 'Supplier payment follow-up'
      : customer
        ? `Collect khata from ${customer.name}`
        : transcript;

    return {
      intent: 'create_reminder',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Schedule reminder: ${title}`,
      confidence: 0.92,
      needsClarification: false,
      summaryTitle: 'Create Business Reminder',
      spokenResponse:
        lang === 'en'
          ? `I've prepared a reminder: ${title}. Please confirm to schedule it.`
          : `मैंने समझा कि आप रिमाइंडर सेट करना चाहते हैं: ${title}। क्या मैं इसे सेव कर दूँ?`,
      reminder: {
        title,
        category: isSupplier ? 'supplier_payment' : customer ? 'customer_credit_due' : 'pending_transaction',
        dueAt: targetDate.toISOString(),
        relatedName: customer?.name || (isSupplier ? 'Local Supplier' : undefined),
        amountPaise,
      },
    };
  }

  // 11. Customer Repayment ("रमेश ने 200 रुपये वापस कर दिए" / "Usme se 200 jama kar lo")
  if (/वापस|जमा|repaid|repayment|returned|paid back|wapas|jama/i.test(norm)) {
    const customer =
      findMatchingCustomer(norm, state.customers) ||
      (context?.lastCustomerId ? state.customers.find((c) => c.id === context.lastCustomerId) : undefined);
    const amounts = extractAmounts(norm);
    if (!customer || amounts.length === 0) {
      return {
        intent: 'clarification_needed',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: 'Clarify customer name and repayment amount',
        confidence: 0.65,
        needsClarification: true,
        clarificationQuestion:
          lang === 'en'
            ? 'Which customer repaid, and how much amount did you receive?'
            : 'किस ग्राहक ने कितने रुपये वापस किए हैं? कृपया नाम और राशि बताएं।',
        summaryTitle: 'Clarification Needed',
        spokenResponse:
          lang === 'en'
            ? 'Please clarify the customer name and repayment amount.'
            : 'कृपया ग्राहक का नाम और राशि स्पष्ट करें।',
      };
    }
    const amountPaise = toPaise(amounts[0]);
    const isUpi = /upi|यूपीआई|gpay|phonepe|paytm/i.test(norm);
    return {
      intent: 'credit_repayment',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Record ${formatINR(amountPaise)} khata repayment from ${customer.name}`,
      confidence: 0.94,
      needsClarification: false,
      summaryTitle: `Khata Repayment — ${customer.name}`,
      spokenResponse:
        lang === 'en'
          ? `I understood you want to record a ${formatINR(amountPaise)} repayment from ${customer.name}. Confirm to save?`
          : `मैंने समझा कि ${customer.name} ने ${formatINR(amountPaise)} वापस किए हैं। क्या मैं इसे दर्ज कर दूँ?`,
      contextUpdate: {
        customerId: customer.id,
        customerName: customer.name,
      },
      credit: {
        customerId: customer.id,
        customerName: customer.name,
        amountPaise,
        paymentMethod: isUpi ? 'upi' : 'cash',
        outstandingAfterPaise: Math.max(0, customer.balancePaise - amountPaise),
      },
    };
  }

  // 11b. Add New Customer ("Naya grahak Rahul Sharma add karo" / "Add customer Priya")
  if (/(?:naya grahak|new customer|add customer|ग्राहक जोड़|ग्राहक ऐड)/i.test(norm)) {
    const cleanedName = transcript
      .replace(/naya grahak|new customer|add customer|ग्राहक जोड़ो|ग्राहक जोड़|add karo|add|करो|नाम/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanedName.length >= 2) {
      return {
        intent: 'add_customer',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `Add new customer ${cleanedName} to Khata`,
        confidence: 0.93,
        needsClarification: false,
        summaryTitle: `Add Customer — ${cleanedName}`,
        spokenResponse:
          lang === 'en'
            ? `Ready to add new customer ${cleanedName} to your Khata. Confirm to save?`
            : `नया ग्राहक ${cleanedName} खाते में जोड़ने के लिए तैयार है। क्या मैं सेव कर दूँ?`,
        customerCreate: {
          name: cleanedName,
          creditLimitPaise: 300000,
        },
      };
    }
  }

  // 12. Customer Credit Given ("रमेश को 500 रुपये उधार दिए" / mixed "500 ka saman becha, 300 cash aur 200 Ramesh ke khate mein")
  if (
    /उधार|udhar|udhaar|credit|khata me|khate me|खाते में/i.test(norm) &&
    !/बिक्री|बेच|बेचा|बेची|sold|sale|becha|bechi|bikri/i.test(norm)
  ) {
    const customer =
      findMatchingCustomer(norm, state.customers) ||
      (context?.lastCustomerId && /unke|उनके|उनका|same customer|aur|usme/i.test(norm)
        ? state.customers.find((c) => c.id === context.lastCustomerId)
        : undefined);
    const amounts = extractAmounts(norm);
    if (amounts.length === 0) {
      return {
        intent: 'clarification_needed',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: 'Clarify customer credit amount',
        confidence: 0.6,
        needsClarification: true,
        clarificationQuestion:
          lang === 'en'
            ? 'How much credit amount should be recorded?'
            : 'कितने रुपये का उधार लिखना है?',
        summaryTitle: 'Clarification Needed',
        spokenResponse:
          lang === 'en'
            ? 'Please specify the rupee amount for customer credit.'
            : 'कितने रुपये का उधार लिखना है?',
      };
    }
    const amountPaise = toPaise(amounts[0]);
    const customerName = customer?.name || 'Walk-in Customer';
    return {
      intent: 'credit_given',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Add ${formatINR(amountPaise)} udhar to ${customerName}`,
      confidence: 0.92,
      needsClarification: !customer,
      clarificationQuestion: !customer
        ? lang === 'en'
          ? `Should I add ${formatINR(amountPaise)} credit to a new customer or select an existing customer?`
          : `क्या ${formatINR(amountPaise)} का उधार नए ग्राहक के नाम पर लिखें या किसी मौजूदा ग्राहक के खाते में?`
        : undefined,
      summaryTitle: `Credit Entry — ${customerName}`,
      spokenResponse:
        lang === 'en'
          ? `I understood that you want to add ${formatINR(amountPaise)} credit to ${customerName}'s account. Shall I record it?`
          : `मैंने समझा कि आप ${customerName} के खाते में ${formatINR(amountPaise)} उधार जोड़ना चाहते हैं। क्या मैं इसे दर्ज कर दूँ?`,
      contextUpdate: customer
        ? { customerId: customer.id, customerName: customer.name }
        : undefined,
      credit: {
        customerId: customer?.id,
        customerName,
        amountPaise,
        outstandingAfterPaise: (customer?.balancePaise || 0) + amountPaise,
      },
    };
  }

  // 12b. Create Supplier Purchase Order ("20 kg Basmati Rice order kar do" / "15 kg sugar mangwa lo")
  if (/(?:purchase order|\border\b|ऑर्डर|mangwa\s*lo|मंगवा\s*लो|मंगवाना है)/i.test(norm)) {
    const directProduct = findMatchingProduct(norm, state.products);
    const contextProduct =
      !directProduct && context?.lastProductId
        ? state.products.find((p) => p.id === context.lastProductId)
        : undefined;
    const product = directProduct || contextProduct;
    if (product) {
      const amounts = extractAmounts(norm);
      const qty = amounts.length > 0 ? amounts[0] : Math.max(1, product.minStockLevel);
      const estimatedTotalPaise = Math.round(qty * product.purchasePricePaise);
      return {
        intent: 'create_po',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `Create purchase order for ${qty} ${product.unit} of ${product.name} from ${product.supplierName}`,
        confidence: 0.94,
        needsClarification: false,
        summaryTitle: `Purchase Order — ${product.name}`,
        spokenResponse:
          lang === 'en'
            ? `Prepared purchase order for ${qty} ${product.unit} of ${product.name} from ${product.supplierName} (~${formatINR(estimatedTotalPaise)}). Confirm?`
            : `${product.supplierName} से ${qty} ${product.unit} ${product.name} (अनुमानित ${formatINR(estimatedTotalPaise)}) का ऑर्डर तैयार है। पुष्टि करें?`,
        contextUpdate: {
          productId: product.id,
          productName: product.name,
        },
        purchaseOrder: {
          supplierId: product.supplierId,
          supplierName: product.supplierName,
          productId: product.id,
          productName: product.name,
          quantity: qty,
          unit: product.unit,
          estimatedTotalPaise,
        },
      };
    }
  }

  // 13. Stock Addition / Removal — including Context-Aware Follow-ups ("10 aur add kar do", "2 darjan Maggi add karo")
  if (/stock|स्टॉक|\badd\s*(?:कर|karo|kar\s*do|kardo|kar|to\s*stock)\b|aur add|और जोड़|और डाल|जोड़|more add|\bremove\b|कम कर|घटा|खराब|damaged/i.test(norm)) {
    const isRemove = /\bremove\b|कम कर|घटा|damaged|expired|खराब/i.test(norm);
    const directProduct = findMatchingProduct(norm, state.products);
    const contextProduct =
      !directProduct && context?.lastProductId
        ? state.products.find((p) => p.id === context.lastProductId)
        : undefined;
    const product = directProduct || contextProduct;
    const qty = product ? extractQuantityWithUnit(norm, product.unit) : 1;

    if (!product) {
      return {
        intent: 'clarification_needed',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: 'Clarify product name for stock adjustment',
        confidence: 0.55,
        needsClarification: true,
        clarificationQuestion:
          lang === 'en'
            ? 'Which product stock should I update?'
            : 'किस सामान का स्टॉक अपडेट करना है?',
        summaryTitle: 'Clarification Needed',
        spokenResponse:
          lang === 'en'
            ? 'Please tell me the product name to update stock.'
            : 'कृपया सामान का नाम बताएं।',
      };
    }

    const delta = isRemove ? -qty : qty;
    const updatedQuantity = Math.max(0, product.quantity + delta);
    const estimatedValuePaise = Math.round(qty * product.purchasePricePaise);

    return {
      intent: isRemove ? 'stock_remove' : 'stock_add',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `${isRemove ? 'Remove' : 'Add'} ${qty} ${product.unit} of ${product.name}`,
      confidence: 0.95,
      needsClarification: false,
      summaryTitle: isRemove ? `Stock Reduction — ${product.name}` : `Stock Addition — ${product.name}`,
      spokenResponse:
        lang === 'en'
          ? `Prepared to ${isRemove ? 'remove' : 'add'} ${qty} ${product.unit} of ${product.name}. New stock will be ${updatedQuantity} ${product.unit}. Confirm to save?`
          : `${product.name} में ${qty} ${product.unit} ${isRemove ? 'कम करने' : 'जोड़ने'} के लिए तैयार है। नया स्टॉक ${updatedQuantity} ${product.unit} होगा। क्या मैं सेव कर दूँ?`,
      contextUpdate: {
        productId: product.id,
        productName: product.name,
      },
      stock: {
        productId: product.id,
        productName: product.name,
        quantity: qty,
        unit: product.unit,
        currentQuantity: product.quantity,
        updatedQuantity,
        purchasePricePaise: product.purchasePricePaise,
        estimatedValuePaise,
      },
    };
  }

  // 14. Expense ("200 रुपये बिजली बिल दिया" / "expense 150")
  if (/expense|खर्च|खर्चा|बिल|bill|rent|किराया|मजदूरी|transport|भाड़ा/i.test(norm)) {
    const amounts = extractAmounts(norm);
    if (amounts.length === 0) {
      return {
        intent: 'clarification_needed',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: 'Clarify shop expense amount',
        confidence: 0.6,
        needsClarification: true,
        clarificationQuestion:
          lang === 'en' ? 'How much expense amount should I record?' : 'कितने रुपये का खर्च दर्ज करना है?',
        summaryTitle: 'Expense Clarification',
        spokenResponse:
          lang === 'en' ? 'Please state the rupee amount for this expense.' : 'कितने रुपये का खर्च दर्ज करना है?',
      };
    }
    const amountPaise = toPaise(amounts[0]);
    const isUpi = /upi|यूपीआई|online/i.test(norm);
    return {
      intent: 'record_expense',
      detectedLanguage,
      detectedLanguageName: langMeta.label,
      translatedMeaning: `Record shop expense of ${formatINR(amountPaise)}`,
      confidence: 0.9,
      needsClarification: false,
      summaryTitle: 'Record Shop Expense',
      spokenResponse:
        lang === 'en'
          ? `Ready to record expense of ${formatINR(amountPaise)}. Please confirm.`
          : `${formatINR(amountPaise)} का खर्च दर्ज करने के लिए तैयार है। कृपया पुष्टि करें।`,
      expense: {
        category: /बिजली|bill|electricity/i.test(norm)
          ? 'Utilities'
          : /किराया|rent/i.test(norm)
            ? 'Rent'
            : /भाड़ा|transport/i.test(norm)
              ? 'Transport'
              : 'Operations',
        description: transcript,
        amountPaise,
        paymentMethod: isUpi ? 'upi' : 'cash',
      },
    };
  }

  // 15. Split / Amount Sale OR Itemized Sale
  const isSalePhrase = /बिक्री|बेच|बेचा|बेची|becha|bechi|bikri|sold|sale|बिका|मिले|रुपये/i.test(norm);
  if (isSalePhrase) {
    const segments = norm.split(/\s*(?:और|and|,)\s*/i);
    const matchedItems: ParsedVoiceItem[] = [];

    for (const seg of segments) {
      const product = findMatchingProduct(seg, state.products);
      if (product) {
        const qty = extractQuantityWithUnit(seg, product.unit);
        matchedItems.push({
          productId: product.id,
          productName: product.name,
          quantity: qty,
          unit: product.unit,
          unitPricePaise: product.sellingPricePaise,
        });
      }
    }

    const cashMatch = norm.match(/(\d+(?:\.\d{1,2})?)\s*(?:रुपये|rupaye|rupees?|rs|₹)?\s*(?:cash|नकद|कैश)/i);
    const upiMatch = norm.match(/(\d+(?:\.\d{1,2})?)\s*(?:रुपये|rupaye|rupees?|rs|₹)?\s*(?:upi|यूपीआई|gpay|phonepe|paytm)/i);
    const creditMatch = norm.match(
      /(\d+(?:\.\d{1,2})?)\s*(?:रुपये|rupaye|rupees?|rs|₹)?\s*(?:[a-z\u0900-\u097F\s]{0,25})?(?:udhar|udhaar|credit|khata|khate|खाते|उधार)/i
    );

    let cashPaise = cashMatch ? toPaise(Number(cashMatch[1])) : 0;
    let upiPaise = upiMatch ? toPaise(Number(upiMatch[1])) : 0;
    const creditPaise = creditMatch ? toPaise(Number(creditMatch[1])) : 0;
    const matchedCustomer = findMatchingCustomer(norm, state.customers);

    if (matchedItems.length > 0) {
      const subtotalPaise = sumPaise(
        matchedItems.map((i) => Math.round(i.quantity * (i.unitPricePaise || 0)))
      );
      const pctDiscountMatch = norm.match(/(\d+(?:\.\d{1,2})?)\s*%\s*(?:discount|off|chhoot|छूट)/i);
      const flatDiscountMatch = norm.match(
        /(\d+(?:\.\d{1,2})?)\s*(?:रुपये|rupaye|rupees?|rs|₹)?\s*(?:discount|off|chhoot|छूट|kam)/i
      );
      const discountPaise = pctDiscountMatch
        ? Math.round((subtotalPaise * Number(pctDiscountMatch[1])) / 100)
        : flatDiscountMatch
          ? toPaise(Number(flatDiscountMatch[1]))
          : 0;
      const computedTotal = Math.max(100, subtotalPaise - Math.min(discountPaise, Math.max(0, subtotalPaise - 100)));

      const hasExplicitPayment = Boolean(cashMatch || upiMatch || creditMatch || /cash|नकद|upi|यूपीआई|card/i.test(lower));
      if (cashPaise === 0 && upiPaise === 0 && creditPaise === 0) {
        if (/upi|यूपीआई/i.test(lower)) upiPaise = computedTotal;
        else cashPaise = computedTotal;
      }

      return {
        intent: 'record_sale',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `Record sale of ${matchedItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(', ')}${
          discountPaise > 0 ? ` (${formatINR(discountPaise)} discount)` : ''
        }`,
        confidence: 0.93,
        needsClarification: !hasExplicitPayment,
        clarificationQuestion: !hasExplicitPayment
          ? lang === 'en'
            ? `Total is ${formatINR(computedTotal)}. Was this paid in Cash, UPI, or Customer Credit (Udhar)?`
            : `कुल बिल ${formatINR(computedTotal)} बना। क्या ग्राहक ने नकद दिया, यूपीआई किया, या उधार लिखा जाए?`
          : undefined,
        summaryTitle: `Itemized Sale (${matchedItems.length} item${matchedItems.length > 1 ? 's' : ''})`,
        spokenResponse: !hasExplicitPayment
          ? lang === 'en'
            ? `Total is ${formatINR(computedTotal)}. Please confirm Cash, UPI, or Credit.`
            : `कुल ${formatINR(computedTotal)} की बिक्री है। भुगतान नकद, यूपीआई या उधार बताएं।`
          : lang === 'en'
            ? `Ready to record sale of ${formatINR(computedTotal)}.`
            : `${formatINR(computedTotal)} की बिक्री दर्ज करने के लिए तैयार है।`,
        contextUpdate: {
          productId: matchedItems[0].productId,
          productName: matchedItems[0].productName,
        },
        sale: {
          totalPaise: computedTotal,
          items: matchedItems,
          paymentMethod:
            [cashPaise > 0, upiPaise > 0, creditPaise > 0].filter(Boolean).length > 1
              ? 'split'
              : creditPaise > 0
                ? 'credit'
                : upiPaise > 0
                  ? 'upi'
                  : 'cash',
          cashPaise,
          upiPaise,
          creditPaise,
          customerName: matchedCustomer?.name,
        },
      };
    }

    const amounts = extractAmounts(norm);
    if (amounts.length > 0) {
      const totalPaise = toPaise(amounts[0]);
      const hasPaymentKeyword = Boolean(cashMatch || upiMatch || creditMatch || /cash|नकद|upi|यूपीआई|card/i.test(lower));

      if ([cashPaise > 0, upiPaise > 0, creditPaise > 0].filter(Boolean).length > 1) {
        const splitSum = cashPaise + upiPaise + creditPaise;
        return {
          intent: 'record_sale',
          detectedLanguage,
          detectedLanguageName: langMeta.label,
          translatedMeaning: `Record ${formatINR(splitSum)} split sale (${formatINR(cashPaise)} cash, ${formatINR(upiPaise)} UPI, ${formatINR(creditPaise)} credit)`,
          confidence: 0.96,
          needsClarification: false,
          summaryTitle: `Split Sale (${formatINR(splitSum)})`,
          spokenResponse:
            lang === 'en'
              ? `Recording ${formatINR(splitSum)} split sale. Confirm to save?`
              : `${formatINR(splitSum)} की स्प्लिट बिक्री (${formatINR(cashPaise)} नकद, ${formatINR(upiPaise)} यूपीआई${creditPaise > 0 ? `, ${formatINR(creditPaise)} उधार` : ''}) दर्ज करने के लिए तैयार है।`,
          contextUpdate: matchedCustomer
            ? { customerId: matchedCustomer.id, customerName: matchedCustomer.name }
            : undefined,
          sale: {
            totalPaise: splitSum,
            items: [],
            paymentMethod: 'split',
            cashPaise,
            upiPaise,
            creditPaise,
            customerName: matchedCustomer?.name,
          },
        };
      }

      if (!hasPaymentKeyword) {
        return {
          intent: 'clarification_needed',
          detectedLanguage,
          detectedLanguageName: langMeta.label,
          translatedMeaning: `Clarify payment mode for ${formatINR(totalPaise)}`,
          confidence: 0.7,
          needsClarification: true,
          clarificationQuestion:
            lang === 'en'
              ? `Did you receive ${formatINR(totalPaise)} as a cash/UPI sale, or was it given on customer credit (udhar)?`
              : `क्या ${formatINR(totalPaise)} की नकद बिक्री हुई है या ग्राहक को उधार दिया है?`,
          summaryTitle: 'Payment Method Clarification',
          spokenResponse:
            lang === 'en'
              ? `Did you receive ${formatINR(totalPaise)} by Cash, UPI, or Credit?`
              : `क्या ${formatINR(totalPaise)} की नकद बिक्री हुई है या ग्राहक को उधार दिया है?`,
          sale: {
            totalPaise,
            items: [],
            paymentMethod: 'cash',
            cashPaise: totalPaise,
            upiPaise: 0,
            creditPaise: 0,
          },
        };
      }

      const isUpi = /upi|यूपीआई/i.test(lower);
      return {
        intent: 'record_sale',
        detectedLanguage,
        detectedLanguageName: langMeta.label,
        translatedMeaning: `Record ${formatINR(totalPaise)} ${isUpi ? 'UPI' : 'Cash'} sale`,
        confidence: 0.92,
        needsClarification: false,
        summaryTitle: `Quick Sale (${formatINR(totalPaise)})`,
        spokenResponse:
          lang === 'en'
            ? `Ready to record ${formatINR(totalPaise)} ${isUpi ? 'UPI' : 'Cash'} sale.`
            : `${formatINR(totalPaise)} की ${isUpi ? 'यूपीआई' : 'नकद'} बिक्री दर्ज करने के लिए तैयार है।`,
        sale: {
          totalPaise,
          items: [],
          paymentMethod: isUpi ? 'upi' : 'cash',
          cashPaise: isUpi ? 0 : totalPaise,
          upiPaise: isUpi ? totalPaise : 0,
          creditPaise: 0,
        },
      };
    }
  }

  return {
    intent: 'unknown',
    detectedLanguage,
    detectedLanguageName: langMeta.label,
    translatedMeaning: 'Unclear or unrecognized shop command',
    confidence: 0.2,
    needsClarification: true,
    clarificationQuestion:
      lang === 'en'
        ? 'I could not match a shop action cleanly. Please repeat or ask about sales, profit, stock, khata, or reorders.'
        : 'मैं यह निर्देश पूरी तरह समझ नहीं पाया। कृपया बिक्री, स्टॉक, उधार, मुनाफ़ा या खर्च से जुड़ा वाक्य दोबारा बोलें।',
    summaryTitle: 'Please Repeat or Clarify',
    spokenResponse:
      lang === 'en'
        ? 'Could you repeat that with product, customer, or amount details?'
        : 'कृपया सामान, ग्राहक या राशि के साथ दोबारा बोलें।',
  };
}
