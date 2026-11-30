import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel, Type } from '@google/genai';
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
} from '../shared/finance.ts';
import type {
  AppRouteTab,
  LanguagePreference,
  ParsedVoiceIntent,
  StoreState,
  VoiceConversationContext,
  VoiceOutputMode,
  VoiceTimePeriod,
} from '../shared/types.ts';
import { buildTimePeriodFilter, parseVoiceCommandLocally } from '../shared/voiceParser.ts';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function buildStoreAdvisorContext(state: StoreState, preferredLanguage: LanguagePreference): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const todayProfit = calculateProfitMetrics(state.sales, state.expenses, (ts) => ts.slice(0, 10) === todayIso);
  const allProfit = calculateProfitMetrics(state.sales, state.expenses);
  const cashInHand = calculateCashInHandPaise(state);
  const totalKhataReceivable = calculateTotalReceivablesPaise(state.customers);
  const reorders = computeReorderRecommendations(state.products, state.sales);
  const gst = calculateGSTInputOutputSummary(state.taxRecords);

  const topDebtors = [...state.customers]
    .filter((c) => c.balancePaise > 0)
    .sort((a, b) => b.balancePaise - a.balancePaise)
    .slice(0, 5)
    .map((c) => `${c.name}: ${formatINR(c.balancePaise)}`)
    .join(', ');

  const urgentStock = reorders
    .slice(0, 6)
    .map((r) => `${r.productName} (${r.currentQuantity} ${r.unit}, suggest order +${r.suggestedOrderQty})`)
    .join('; ');

  return `Store Name: ${state.shop.name} (${state.shop.city}), Owner: ${state.shop.ownerName}
Preferred Language: ${preferredLanguage === 'en' ? 'English' : 'Hindi (Devanagari only — never Romanized Hindi)'}
Today's Sales: ${formatINR(todayProfit.revenuePaise)} (${todayProfit.saleCount} bills), Today Net Profit: ${formatINR(todayProfit.netOperatingProfitPaise)}
30-Day Revenue: ${formatINR(allProfit.revenuePaise)}, Gross Margin: ${allProfit.grossMarginPercent}%, Net Profit: ${formatINR(allProfit.netOperatingProfitPaise)}
Cash in Galla: ${formatINR(cashInHand)}
Total Customer Khata Receivable: ${formatINR(totalKhataReceivable)} (Top debtors: ${topDebtors || 'None'})
Inventory SKUs: ${state.products.length}, Low/Critical Stock: ${urgentStock || 'All healthy'}
GST Output Tax: ${formatINR(gst.outputTaxPaise)}, Input ITC: ${formatINR(gst.inputItcPaise)}, Net Payable: ${formatINR(gst.netPayablePaise)}`;
}

export interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

export async function chatWithBusinessAdvisor(params: {
  message: string;
  history: ChatTurnInput[];
  speedMode?: 'balanced' | 'fast';
  state: StoreState;
  preferredLanguage: LanguagePreference;
}): Promise<{ reply?: string; model?: string; error?: string; statusCode?: number }> {
  const ai = getClient();
  if (!ai) {
    return {
      error: 'GEMINI_API_KEY is not configured on the server.',
      statusCode: 503,
    };
  }

  const model = params.speedMode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
  const contextBlock = buildStoreAdvisorContext(params.state, params.preferredLanguage);

  try {
    const chat = ai.chats.create({
      model,
      history: params.history.slice(-16).map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      config: {
        systemInstruction: `You are VyaaparAid Business Advisor for an Indian neighborhood kirana/retail shopkeeper.
Use ONLY the verified store numbers provided below when quoting metrics. Never invent sales, stock, or customer balances.
Respond concisely (under 140 words unless asked for a draft message or detailed breakdown) in ${
          params.preferredLanguage === 'en'
            ? 'clear, practical Indian business English'
            : 'natural, respectful Hindi in clean Devanagari script only'
        }.
Include actionable advice for reorder priorities, polite khata payment collection drafts, cash management, or GST ITC checks.

LIVE VERIFIED STORE LEDGER:
${contextBlock}`,
      },
    });

    const response = await chat.sendMessage({ message: params.message });
    const reply = (response.text ?? '').trim();
    if (!reply) {
      return { error: 'Empty response from Gemini model.', statusCode: 502 };
    }
    return { reply, model };
  } catch (err) {
    console.error('Gemini chat advisor error:', err);
    return {
      error: err instanceof Error ? err.message : 'Business advisor chat failed.',
      statusCode: 502,
    };
  }
}

export async function connectGeminiLiveVoiceSession(params: {
  state: StoreState;
  preferredLanguage: LanguagePreference;
  onAudio: (base64Audio24k: string) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onInterrupted: () => void;
  onError: (msg: string) => void;
  onClose: () => void;
}) {
  const ai = getClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured for Gemini Live voice conversations.');
  }

  const contextBlock = buildStoreAdvisorContext(params.state, params.preferredLanguage);
  const catalogLine = params.state.products
    .slice(0, 30)
    .map((p) => `${p.name} (₹${p.sellingPricePaise / 100}/${p.unit}, qty:${p.quantity})`)
    .join('; ');
  const customersLine = params.state.customers
    .slice(0, 15)
    .map((c) => `${c.name} (udhar ₹${c.balancePaise / 100})`)
    .join(', ');
  const suppliersLine = params.state.suppliers
    .slice(0, 10)
    .map((s) => `${s.name} (${s.category})`)
    .join(', ');

  const session = await ai.live.connect({
    model: 'gemini-3.8-live',
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      systemInstruction: `You are VyaaparAid Live, a warm, fast voice business advisor speaking directly with an Indian shopkeeper at the store counter.
Keep every spoken reply concise (2 to 4 crisp sentences), practical, and grounded strictly in the live store numbers below.
Respond in ${params.preferredLanguage === 'en' ? 'clear Indian English' : 'clean, respectful Hindi'} matching the speaker.

LIVE STORE CONTEXT:
${contextBlock}
TOP CATALOG SKUS: ${catalogLine || 'None'}
CUSTOMERS: ${customersLine || 'None'}
SUPPLIERS: ${suppliersLine || 'None'}`,
    },
    callbacks: {
      onmessage: (message: LiveServerMessage) => {
        const content = message.serverContent;
        if (content?.inputTranscription?.text) {
          params.onInputTranscript(content.inputTranscription.text);
        }
        if (content?.outputTranscription?.text) {
          params.onOutputTranscript(content.outputTranscription.text);
        }
        for (const part of content?.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            params.onAudio(part.inlineData.data);
          }
        }
        if (content?.interrupted) {
          params.onInterrupted();
        }
      },
      onerror: (err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Gemini Live connection error';
        params.onError(msg);
      },
      onclose: () => {
        params.onClose();
      },
    },
  });

  return session;
}

export async function transcribeAudioWithGemini(
  base64Audio: string,
  mimeType: string,
  state?: StoreState,
  speechHint?: string
): Promise<{ transcript: string; provider: 'gemini' | 'unavailable'; error?: string }> {
  const ai = getClient();
  if (!ai) {
    return {
      transcript: '',
      provider: 'unavailable',
      error: 'GEMINI_API_KEY is not configured for cloud audio transcription.',
    };
  }

  const vocabTerms = state
    ? [
        ...state.products.slice(0, 35).flatMap((p) => [p.name, p.brand, ...p.hindiAliases.slice(0, 2)]),
        ...state.customers.slice(0, 20).map((c) => c.name),
        ...state.suppliers.slice(0, 10).map((s) => s.name),
      ]
        .filter((v, idx, arr) => Boolean(v && v.trim()) && arr.indexOf(v) === idx)
        .slice(0, 75)
        .join(', ')
    : '';

  const vocabInstruction = vocabTerms
    ? `\nKnown shop vocabulary (prefer exact spelling when heard): ${vocabTerms}.`
    : '';

  const cleanHint = speechHint?.trim();
  const hintInstruction = cleanHint
    ? `\nBrowser live speech hint (use only to disambiguate unclear brand/numeral pronunciation, always trust actual spoken audio first): "${cleanHint}".`
    : '';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'audio/webm',
              data: base64Audio,
            },
          },
          {
            text: `Transcribe this Indian retail Kirana shopkeeper audio accurately in Hindi (Devanagari or Romanized counter Hindi) and Indian English. Ignore background fan, street traffic, or store counter noise. Preserve numbers, rupees, quantities, weights (kg, gram, ml, litre, packet, dozen/darjan, piece), product names, and customer names faithfully.${vocabInstruction}${hintInstruction} Output ONLY the clean transcript text without quotes or commentary.`,
          },
        ],
      },
    });
    return {
      transcript: (response.text ?? '').trim(),
      provider: 'gemini',
    };
  } catch (err) {
    console.error('Gemini transcription error:', err);
    return {
      transcript: '',
      provider: 'unavailable',
      error: err instanceof Error ? err.message : 'Audio transcription failed',
    };
  }
}

export async function synthesizeSpeechWithGemini(
  text: string,
  language: LanguagePreference
): Promise<{ audioBase64?: string; mimeType?: string; provider: 'gemini' | 'fallback'; error?: string }> {
  const ai = getClient();
  if (!ai) {
    return {
      provider: 'fallback',
      error: 'GEMINI_API_KEY not configured; use browser speech synthesis fallback.',
    };
  }

  try {
    const style =
      language === 'en'
        ? 'Warm, crisp, friendly Indian English business assistant voice'
        : 'Warm, respectful, clear Hindi Indian shop assistant voice';

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return { provider: 'fallback', error: 'No audio returned from TTS model.' };
    }
    return {
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
      provider: 'gemini',
    };
  } catch (err) {
    console.error('Gemini TTS error:', err);
    return {
      provider: 'fallback',
      error: err instanceof Error ? err.message : 'TTS failed',
    };
  }
}

export async function interpretVoiceWithGemini(
  transcript: string,
  state: StoreState,
  preferredLanguage: LanguagePreference,
  conversationContext?: VoiceConversationContext,
  voiceOutputMode: VoiceOutputMode = 'auto'
): Promise<{
  parsed: ParsedVoiceIntent;
  provider: 'gemini' | 'local_deterministic';
  warning?: string;
}> {
  const local = parseVoiceCommandLocally(
    transcript,
    state,
    preferredLanguage,
    conversationContext,
    voiceOutputMode
  );

  // Pure deterministic calculations and clear exact-match local intents execute immediately without LLM latency or hallucination
  if (
    local.intent === 'profit_query' ||
    local.intent === 'revenue_query' ||
    local.intent === 'gst_query' ||
    local.intent === 'stock_query' ||
    local.intent === 'price_query' ||
    local.intent === 'expiry_query' ||
    local.intent === 'credit_query' ||
    local.intent === 'cash_balance_query' ||
    local.intent === 'online_payment_query' ||
    local.intent === 'reorder_query' ||
    local.intent === 'daily_summary' ||
    local.intent === 'top_product_query' ||
    local.intent === 'cash_closing' ||
    local.intent === 'navigate' ||
    (!local.needsClarification &&
      local.confidence >= 0.94 &&
      local.intent !== 'unknown' &&
      local.intent !== 'business_question')
  ) {
    return { parsed: local, provider: 'local_deterministic' };
  }

  const ai = getClient();
  if (!ai) {
    return {
      parsed: local,
      provider: 'local_deterministic',
      warning: 'Cloud AI key unavailable; processed with local deterministic parser.',
    };
  }

  try {
    const productCatalogSummary = state.products
      .slice(0, 50)
      .map(
        (p) =>
          `${p.id}|${p.name}|aliases:${p.hindiAliases.join(',')}|unit:${p.unit}|priceRs:${p.sellingPricePaise / 100}|qty:${p.quantity}|supplier:${p.supplierName}`
      )
      .join('\n');

    const customerList = state.customers.map((c) => `${c.id}|${c.name}|balRs:${c.balancePaise / 100}`).join('\n');
    const supplierList = state.suppliers.map((s) => `${s.id}|${s.name}|cat:${s.category}`).join('\n');
    const pendingDraftNote = conversationContext?.pendingDraft
      ? `Pending Clarification Draft: intent=${conversationContext.pendingDraft.intent}, summary="${conversationContext.pendingDraft.summaryTitle}", totalRs=${
          (conversationContext.pendingDraft.sale?.totalPaise ||
            conversationContext.pendingDraft.credit?.amountPaise ||
            0) / 100
        }`
      : 'Pending Clarification Draft: None';

    const ctxSummary = conversationContext
      ? `Active Screen: ${conversationContext.activeScreen || 'voice'}
Last Referenced Product: ${conversationContext.lastProductName || 'None'} (${conversationContext.lastProductId || ''})
Last Referenced Customer: ${conversationContext.lastCustomerName || 'None'} (${conversationContext.lastCustomerId || ''})
${pendingDraftNote}
Recent Turns: ${conversationContext.recentTurns
          .slice(-3)
          .map((t) => `User: "${t.userText}" -> Assistant: "${t.assistantText}"`)
          .join(' | ')}`
      : 'None';

    const targetOutputLangInstruction =
      voiceOutputMode === 'en'
        ? 'English'
        : voiceOutputMode === 'hi'
          ? 'Hindi (Devanagari)'
          : 'Auto-match the speaker (use Hindi Devanagari if they spoke Hindi or mixed Indian languages, or crisp English if they spoke English)';

    const storeDigest = buildStoreAdvisorContext(state, preferredLanguage);

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Shopkeeper spoken command: "${transcript}"
Response Voice Preference: ${targetOutputLangInstruction}

Conversation Context:
${ctxSummary}

Live Store Financial Digest:
${storeDigest}

Shop Inventory Catalog:
${productCatalogSummary}

Shop Customers (Khata):
${customerList}

Shop Suppliers:
${supplierList}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: `You are VyaaparAid Universal Voice AI, a deeply trained Hindi and English operating agent for an Indian retail Kirana store.
Understand natural speech in Hindi (Devanagari & conversational spoken Hindi) and Indian English, including Devanagari digits (१०), Indian fractional weights (पाव=0.25, आधा=0.5, पौने=0.75, सवा=1.25, डेढ़=1.5, ढाई=2.5, दर्जन=12), metric weight conversion (500 gram sugar -> 0.5 kg), discounts ("20 rupaye discount" / "10% chhoot"), and noisy phonetic ASR drifts.

TRAINING EXAMPLES (follow these patterns strictly):
1. "Aaj kitna profit hua?" -> intent="profit_query", timePeriod="today", detectedLanguage="hi", detectedLanguageName="Hindi"
2. "Pickle mahine kitten ka profit hub?" -> phonetic recovery for "पिछले महीने कितने का प्रॉफिट हुआ?" -> intent="profit_query", timePeriod="previous_month"
3. "Is mahine ka GST kitna banta hai?" -> intent="gst_query", timePeriod="this_month"
4. "10 aur add kar do" (when Last Referenced Product = Maggi) -> intent="stock_add", items=[{productId, productName:"Maggi...", quantity:10}]
5. "Usme se 200 jama kar lo" (when Last Referenced Customer = Ramesh) -> intent="credit_repayment", customerName:"Ramesh...", totalRupees:200
6. "500 ka saman becha, 300 cash aur 200 Ramesh ke khate mein" -> intent="record_sale", cashRupees:300, creditRupees:200, customerName:"Ramesh..."
7. "20 kg Basmati Rice order kar do" -> intent="create_po", items=[{productId, productName:"Basmati Rice...", quantity:20}]
8. "Galle se 500 rupaye nikale chai-paani ke liye" -> intent="cash_movement", cashMovementType="withdrawal", totalRupees:500
9. "Naya grahak Rahul Verma add karo" -> intent="add_customer", newCustomerName:"Rahul Verma"
10. "2 kilo chawal aur 1 kilo dal bechi" (no payment mode stated) -> intent="record_sale", needsClarification=true, ask Cash / UPI / Udhar
11. "UPI se aaye" (when Pending Clarification Draft is an unpaid itemized sale) -> resolve draft into intent="record_sale", needsClarification=false, upiRupees=totalRs
12. "500 gram sugar bechi cash mein" -> intent="record_sale", items=[{productName:"India Gate Sugar", quantity:0.5, unit:"kg"}], cashRupees=sellingPrice*0.5
13. "Maggi ka rate kya hai?" -> intent="price_query", items=[{productName:"Maggi 2-Minute Noodles"}]
14. "Kaun sa saman expire hone wala hai?" -> intent="expiry_query"
15. "Aaj kiska udhar lena hai?" -> intent="credit_query", detectedLanguage="hi", detectedLanguageName="Hindi"
16. "Kaun sa saman kam hai?" -> intent="reorder_query", detectedLanguage="hi", detectedLanguageName="Hindi"

RULES:
- Extract the true semantic intent and summarize the meaning in "translatedMeaning".
- Use Conversation Context & Pending Clarification Draft to resolve pronouns or follow-ups ("10 aur", "usme se", "UPI se aaye", "Ramesh ke udhar mein"). NEVER invent or guess an unmentioned rupee amount, customer, or product.
- Convert smaller units (grams -> kg by /1000, ml -> L by /1000, dozen/darjan -> *12) to match the product's catalog unit.
- Never fabricate financial totals, tax numbers, or stock counts — match exact productId/customerId/timePeriod so the verified store ledger computes the response.
- For "business_question", ground "spokenResponse" strictly in Live Store Financial Digest.
- Set detectedLanguage to "hi" or "en" matching the response language, and detectedLanguageName strictly to "Hindi" or "English".`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: {
              type: Type.STRING,
              description:
                'One of: record_sale, stock_add, stock_remove, stock_query, price_query, expiry_query, record_expense, credit_given, credit_repayment, credit_query, add_customer, profit_query, revenue_query, gst_query, cash_closing, cash_movement, cash_balance_query, online_payment_query, create_reminder, create_po, reorder_query, daily_summary, top_product_query, navigate, business_question, clarification_needed, unknown',
            },
            detectedLanguage: { type: Type.STRING, description: 'hi or en' },
            detectedLanguageName: { type: Type.STRING },
            translatedMeaning: { type: Type.STRING },
            timePeriod: {
              type: Type.STRING,
              description: 'today, yesterday, this_week, this_month, previous_month, or all',
            },
            targetTab: {
              type: Type.STRING,
              description:
                'home, voice, sales, inventory, khata, cashbook, purchases, marketplace, reports, reminders, tax, daily_log, growth, or settings',
            },
            confidence: { type: Type.NUMBER },
            needsClarification: { type: Type.BOOLEAN },
            clarificationQuestion: { type: Type.STRING },
            summaryTitle: { type: Type.STRING },
            spokenResponse: { type: Type.STRING },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  productId: { type: Type.STRING },
                  productName: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                },
              },
            },
            totalRupees: { type: Type.NUMBER },
            paymentMethod: { type: Type.STRING },
            cashRupees: { type: Type.NUMBER },
            upiRupees: { type: Type.NUMBER },
            creditRupees: { type: Type.NUMBER },
            customerId: { type: Type.STRING },
            customerName: { type: Type.STRING },
            newCustomerName: { type: Type.STRING },
            newCustomerPhone: { type: Type.STRING },
            expenseCategory: { type: Type.STRING },
            expenseDescription: { type: Type.STRING },
            cashMovementType: {
              type: Type.STRING,
              description: 'withdrawal, deposit, cash_paid, or cash_received',
            },
            cashMovementDescription: { type: Type.STRING },
            supplierName: { type: Type.STRING },
            reminderTitle: { type: Type.STRING },
            reminderDueIso: { type: Type.STRING },
          },
          required: ['intent', 'detectedLanguage', 'needsClarification', 'summaryTitle', 'spokenResponse'],
        },
      },
    });

    const rawJson = (response.text ?? '{}').trim();
    const aiOut = JSON.parse(rawJson) as {
      intent: ParsedVoiceIntent['intent'];
      detectedLanguage: LanguagePreference;
      detectedLanguageName?: string;
      translatedMeaning?: string;
      timePeriod?: VoiceTimePeriod;
      targetTab?: AppRouteTab;
      confidence?: number;
      needsClarification: boolean;
      clarificationQuestion?: string;
      summaryTitle: string;
      spokenResponse: string;
      items?: Array<{ productId?: string; productName: string; quantity: number; unit: string }>;
      totalRupees?: number;
      paymentMethod?: string;
      cashRupees?: number;
      upiRupees?: number;
      creditRupees?: number;
      customerId?: string;
      customerName?: string;
      newCustomerName?: string;
      newCustomerPhone?: string;
      expenseCategory?: string;
      expenseDescription?: string;
      cashMovementType?: 'withdrawal' | 'deposit' | 'cash_paid' | 'cash_received';
      cashMovementDescription?: string;
      supplierName?: string;
      reminderTitle?: string;
      reminderDueIso?: string;
    };

    const effectiveLang: LanguagePreference =
      voiceOutputMode === 'en'
        ? 'en'
        : voiceOutputMode === 'hi'
          ? 'hi'
          : aiOut.detectedLanguage === 'en'
            ? 'en'
            : 'hi';

    if (aiOut.intent === 'navigate' && aiOut.targetTab) {
      return {
        provider: 'gemini',
        parsed: {
          intent: 'navigate',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.93,
          needsClarification: false,
          summaryTitle: aiOut.summaryTitle,
          spokenResponse: aiOut.spokenResponse,
          targetTab: aiOut.targetTab,
          queryResult: {
            headline: `Open ${aiOut.targetTab}`,
            valueText: 'Screen Opened',
            suggestedTab: aiOut.targetTab,
            details: [aiOut.translatedMeaning || `Switched to ${aiOut.targetTab}`],
          },
        },
      };
    }

    if (aiOut.intent === 'stock_query') {
      const firstItem = aiOut.items?.[0];
      const product =
        (firstItem?.productId ? state.products.find((p) => p.id === firstItem.productId) : undefined) ||
        state.products.find((p) => p.name.toLowerCase().includes((firstItem?.productName || '').toLowerCase())) ||
        (conversationContext?.lastProductId
          ? state.products.find((p) => p.id === conversationContext.lastProductId)
          : undefined);
      if (product) {
        const health = computeStockHealth(product);
        return {
          provider: 'gemini',
          parsed: {
            intent: 'stock_query',
            detectedLanguage: effectiveLang,
            detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
            translatedMeaning: aiOut.translatedMeaning || `Check stock of ${product.name}`,
            confidence: aiOut.confidence || 0.94,
            needsClarification: false,
            summaryTitle: `Stock Check — ${product.name}`,
            spokenResponse:
              effectiveLang === 'en'
                ? `You have ${product.quantity} ${product.unit} of ${product.name} in stock.`
                : `आपके पास ${product.name} के ${product.quantity} ${product.unit} बचे हैं।`,
            contextUpdate: { productId: product.id, productName: product.name },
            queryResult: {
              headline: `${product.name} Available`,
              valueText: `${product.quantity} ${product.unit}`,
              suggestedTab: 'inventory',
              details: [
                `Price: ${formatINR(product.sellingPricePaise)} / ${product.unit}`,
                `Min Threshold: ${product.minStockLevel} ${product.unit} (${health.replace('_', ' ')})`,
              ],
            },
          },
        };
      }
    }

    if (aiOut.intent === 'price_query') {
      const firstItem = aiOut.items?.[0];
      const product =
        (firstItem?.productId ? state.products.find((p) => p.id === firstItem.productId) : undefined) ||
        state.products.find((p) => p.name.toLowerCase().includes((firstItem?.productName || '').toLowerCase())) ||
        (conversationContext?.lastProductId
          ? state.products.find((p) => p.id === conversationContext.lastProductId)
          : undefined);
      if (product) {
        return {
          provider: 'gemini',
          parsed: {
            intent: 'price_query',
            detectedLanguage: effectiveLang,
            detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
            translatedMeaning: aiOut.translatedMeaning || `Check selling rate of ${product.name}`,
            confidence: aiOut.confidence || 0.94,
            needsClarification: false,
            summaryTitle: `Rate Check — ${product.name}`,
            spokenResponse:
              effectiveLang === 'en'
                ? `${product.name} sells at ${formatINR(product.sellingPricePaise)} per ${product.unit}. Cost price is ${formatINR(product.purchasePricePaise)}.`
                : `${product.name} का विक्रय मूल्य ${formatINR(product.sellingPricePaise)} प्रति ${product.unit} है।`,
            contextUpdate: { productId: product.id, productName: product.name },
            queryResult: {
              headline: `${product.name} Rate`,
              valueText: `${formatINR(product.sellingPricePaise)} / ${product.unit}`,
              suggestedTab: 'inventory',
              details: [
                `Purchase Cost: ${formatINR(product.purchasePricePaise)} / ${product.unit}`,
                `In Stock: ${product.quantity} ${product.unit}`,
              ],
            },
          },
        };
      }
    }

    if (aiOut.intent === 'expiry_query') {
      const expiring = state.products
        .filter((p) => computeStockHealth(p) === 'expiring_soon')
        .sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''));
      return {
        provider: 'gemini',
        parsed: {
          intent: 'expiry_query',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning || 'Check products expiring soon',
          confidence: aiOut.confidence || 0.94,
          needsClarification: false,
          summaryTitle: 'Expiring & Shelf-Life Check',
          spokenResponse:
            expiring.length === 0
              ? effectiveLang === 'en'
                ? 'No items in stock are close to expiry right now.'
                : 'फिलहाल दुकान में कोई भी सामान एक्सपायर होने के करीब नहीं है।'
              : effectiveLang === 'en'
                ? `${expiring.length} items need shelf-life attention, starting with ${expiring[0].name}.`
                : `${expiring.length} सामान एक्सपायर होने के करीब हैं, सबसे पहले ${expiring[0].name}।`,
          queryResult: {
            headline: `${expiring.length} Items Expiring Soon`,
            valueText: expiring[0]?.name || 'All Fresh',
            suggestedTab: 'inventory',
            details: expiring
              .slice(0, 4)
              .map((p) => `${p.name}: ${p.quantity} ${p.unit} (Expiry: ${p.expiryDate || 'N/A'})`),
          },
        },
      };
    }

    if (aiOut.intent === 'profit_query' || aiOut.intent === 'revenue_query') {
      const period: VoiceTimePeriod = aiOut.timePeriod || 'today';
      const metrics = calculateProfitMetrics(state.sales, state.expenses, buildTimePeriodFilter(period));
      const periodWord = period.replace('_', ' ');
      const isRev = aiOut.intent === 'revenue_query';
      const valPaise = isRev ? metrics.revenuePaise : metrics.netOperatingProfitPaise;
      return {
        provider: 'gemini',
        parsed: {
          intent: aiOut.intent,
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          timePeriod: period,
          confidence: aiOut.confidence || 0.94,
          needsClarification: false,
          summaryTitle: isRev ? `Sales (${periodWord})` : `Profit (${periodWord})`,
          spokenResponse:
            effectiveLang === 'en'
              ? `${periodWord} ${isRev ? 'total sales are' : 'net operating profit is'} ${formatINR(valPaise)} across ${metrics.saleCount} bills.`
              : `${periodWord} में कुल ${metrics.saleCount} बिक्री हुई और ${isRev ? 'कुल बिक्री' : 'शुद्ध मुनाफ़ा'} ${formatINR(valPaise)} है।`,
          contextUpdate: { timePeriod: period },
          queryResult: {
            headline: isRev ? `Sales (${periodWord})` : `Net Profit (${periodWord})`,
            valueText: formatINR(valPaise),
            dateRangeLabel: periodWord,
            suggestedTab: isRev ? 'sales' : 'reports',
            details: [
              `Revenue: ${formatINR(metrics.revenuePaise)}`,
              `Gross Profit: ${formatINR(metrics.grossProfitPaise)} (${metrics.grossMarginPercent}%)`,
              `Expenses: ${formatINR(metrics.expensesPaise)}`,
            ],
          },
        },
      };
    }

    if (aiOut.intent === 'cash_balance_query') {
      const cash = calculateCashInHandPaise(state);
      return {
        provider: 'gemini',
        parsed: {
          intent: 'cash_balance_query',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: 0.95,
          needsClarification: false,
          summaryTitle: 'Cash in Galla Balance',
          spokenResponse:
            effectiveLang === 'en'
              ? `Your current verified cash balance is ${formatINR(cash)}.`
              : `आपके गल्ले में अभी कुल नकद ${formatINR(cash)} है।`,
          queryResult: {
            headline: 'Verified Drawer Cash',
            valueText: formatINR(cash),
            suggestedTab: 'cashbook',
            details: ['Computed from cashbook ledger receipts minus cash outflows.'],
          },
        },
      };
    }

    if (aiOut.intent === 'online_payment_query') {
      const period: VoiceTimePeriod = aiOut.timePeriod || 'today';
      const metrics = calculateProfitMetrics(state.sales, state.expenses, buildTimePeriodFilter(period));
      const digital = metrics.upiSalesPaise + metrics.cardSalesPaise + metrics.bankSalesPaise;
      return {
        provider: 'gemini',
        parsed: {
          intent: 'online_payment_query',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          timePeriod: period,
          confidence: 0.94,
          needsClarification: false,
          summaryTitle: 'Online & UPI Collections',
          spokenResponse:
            effectiveLang === 'en'
              ? `Total online payments are ${formatINR(digital)}, including ${formatINR(metrics.upiSalesPaise)} via UPI.`
              : `कुल ऑनलाइन पेमेंट ${formatINR(digital)} आए हैं, जिसमें ${formatINR(metrics.upiSalesPaise)} यूपीआई से हैं।`,
          queryResult: {
            headline: 'Digital & UPI Totals',
            valueText: formatINR(digital),
            suggestedTab: 'sales',
            details: [
              `UPI: ${formatINR(metrics.upiSalesPaise)}`,
              `Card: ${formatINR(metrics.cardSalesPaise)} · Bank: ${formatINR(metrics.bankSalesPaise)}`,
            ],
          },
        },
      };
    }

    if (aiOut.intent === 'reorder_query') {
      const reorders = computeReorderRecommendations(state.products, state.sales);
      return {
        provider: 'gemini',
        parsed: {
          intent: 'reorder_query',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: 0.94,
          needsClarification: false,
          summaryTitle: 'Stock Reorder Suggestions',
          spokenResponse:
            reorders.length === 0
              ? effectiveLang === 'en'
                ? 'All stock items are currently at healthy levels.'
                : 'फिलहाल दुकान में सभी सामान पर्याप्त मात्रा में हैं।'
              : effectiveLang === 'en'
                ? `${reorders.length} items need reordering, starting with ${reorders[0].productName}.`
                : `${reorders.length} सामान मंगवाने की ज़रूरत है, सबसे पहले ${reorders[0].productName}।`,
          queryResult: {
            headline: `${reorders.length} Items Recommended`,
            valueText: reorders[0]?.productName || 'All Healthy',
            suggestedTab: 'inventory',
            details: reorders
              .slice(0, 4)
              .map((r) => `${r.productName}: ${r.currentQuantity} ${r.unit} left (+${r.suggestedOrderQty} suggested)`),
          },
        },
      };
    }

    if (aiOut.intent === 'daily_summary') {
      const todayLogs = state.activityLogs.filter((l) => isSameDayISO(l.timestamp));
      const todayProfit = calculateProfitMetrics(state.sales, state.expenses, (ts) => isSameDayISO(ts));
      return {
        provider: 'gemini',
        parsed: {
          intent: 'daily_summary',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: 0.95,
          needsClarification: false,
          summaryTitle: 'Daily Shop Summary',
          spokenResponse:
            effectiveLang === 'en'
              ? `Today you had ${todayProfit.saleCount} sales totaling ${formatINR(todayProfit.revenuePaise)} and net profit ${formatINR(todayProfit.netOperatingProfitPaise)}.`
              : `आज आपकी दुकान में ${todayProfit.saleCount} बिक्री से ${formatINR(todayProfit.revenuePaise)} की कमाई हुई और शुद्ध मुनाफ़ा ${formatINR(todayProfit.netOperatingProfitPaise)} है।`,
          queryResult: {
            headline: `Today's Activity (${todayLogs.length})`,
            valueText: formatINR(todayProfit.revenuePaise),
            suggestedTab: 'daily_log',
            details: todayLogs.slice(0, 4).map((l) => l.description),
          },
        },
      };
    }

    if (aiOut.intent === 'business_question') {
      return {
        provider: 'gemini',
        parsed: {
          intent: 'business_question',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.9,
          needsClarification: false,
          summaryTitle: aiOut.summaryTitle || 'Business Answer',
          spokenResponse: aiOut.spokenResponse,
          queryResult: {
            headline: aiOut.summaryTitle || 'VyaaparAid Insight',
            valueText: 'Advisor Answer',
            details: [aiOut.spokenResponse],
          },
        },
      };
    }

    if (aiOut.intent === 'stock_add' || aiOut.intent === 'stock_remove') {
      const firstItem = aiOut.items?.[0];
      const product =
        (firstItem?.productId ? state.products.find((p) => p.id === firstItem.productId) : undefined) ||
        state.products.find((p) => p.name.toLowerCase().includes((firstItem?.productName || '').toLowerCase())) ||
        (conversationContext?.lastProductId
          ? state.products.find((p) => p.id === conversationContext.lastProductId)
          : undefined);
      if (product) {
        const qty = Math.max(0.1, Number(firstItem?.quantity) || 1);
        const delta = aiOut.intent === 'stock_remove' ? -qty : qty;
        return {
          provider: 'gemini',
          parsed: {
            intent: aiOut.intent,
            detectedLanguage: effectiveLang,
            detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
            translatedMeaning: aiOut.translatedMeaning,
            confidence: aiOut.confidence || 0.92,
            needsClarification: aiOut.needsClarification,
            clarificationQuestion: aiOut.clarificationQuestion,
            summaryTitle: aiOut.summaryTitle,
            spokenResponse: aiOut.spokenResponse,
            contextUpdate: { productId: product.id, productName: product.name },
            stock: {
              productId: product.id,
              productName: product.name,
              quantity: qty,
              unit: product.unit,
              currentQuantity: product.quantity,
              updatedQuantity: Math.max(0, product.quantity + delta),
              purchasePricePaise: product.purchasePricePaise,
              estimatedValuePaise: Math.round(qty * product.purchasePricePaise),
            },
          },
        };
      }
    }

    if (aiOut.intent === 'record_sale') {
      const mappedItems = (aiOut.items || []).map((item) => {
        const prod =
          (item.productId ? state.products.find((p) => p.id === item.productId) : undefined) ||
          state.products.find((p) => p.name.toLowerCase().includes(item.productName.toLowerCase()));
        return {
          productId: prod?.id,
          productName: prod?.name || item.productName,
          quantity: Math.max(0.1, Number(item.quantity) || 1),
          unit: prod?.unit || item.unit || 'unit',
          unitPricePaise: prod?.sellingPricePaise || 0,
        };
      });
      const itemsSumPaise = sumPaise(mappedItems.map((i) => Math.round(i.quantity * (i.unitPricePaise || 0))));
      const totalPaise = itemsSumPaise > 0 ? itemsSumPaise : toPaise(aiOut.totalRupees || 0);
      const cashPaise = toPaise(aiOut.cashRupees || 0);
      const upiPaise = toPaise(aiOut.upiRupees || 0);
      const creditPaise = toPaise(aiOut.creditRupees || 0);

      return {
        provider: 'gemini',
        parsed: {
          intent: 'record_sale',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.92,
          needsClarification: aiOut.needsClarification || totalPaise <= 0,
          clarificationQuestion: aiOut.clarificationQuestion,
          summaryTitle: aiOut.summaryTitle || `Sale (${formatINR(totalPaise)})`,
          spokenResponse: aiOut.spokenResponse,
          contextUpdate: mappedItems[0]?.productId
            ? { productId: mappedItems[0].productId, productName: mappedItems[0].productName }
            : undefined,
          sale: {
            totalPaise,
            items: mappedItems,
            paymentMethod:
              cashPaise > 0 && upiPaise > 0
                ? 'split'
                : creditPaise > 0
                  ? 'credit'
                  : upiPaise > 0
                    ? 'upi'
                    : 'cash',
            cashPaise: cashPaise === 0 && upiPaise === 0 && creditPaise === 0 ? totalPaise : cashPaise,
            upiPaise,
            creditPaise,
            customerName: aiOut.customerName,
          },
        },
      };
    }

    if (aiOut.intent === 'credit_given' || aiOut.intent === 'credit_repayment') {
      const cust =
        (aiOut.customerId ? state.customers.find((c) => c.id === aiOut.customerId) : undefined) ||
        state.customers.find((c) => c.name.toLowerCase().includes((aiOut.customerName || '').toLowerCase())) ||
        (conversationContext?.lastCustomerId
          ? state.customers.find((c) => c.id === conversationContext.lastCustomerId)
          : undefined);
      const amountPaise = toPaise(aiOut.totalRupees || 0);
      return {
        provider: 'gemini',
        parsed: {
          intent: aiOut.intent,
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.9,
          needsClarification: aiOut.needsClarification || amountPaise <= 0,
          clarificationQuestion: aiOut.clarificationQuestion,
          summaryTitle: aiOut.summaryTitle,
          spokenResponse: aiOut.spokenResponse,
          contextUpdate: cust ? { customerId: cust.id, customerName: cust.name } : undefined,
          credit: {
            customerId: cust?.id,
            customerName: cust?.name || aiOut.customerName || 'Customer',
            amountPaise,
            paymentMethod: (aiOut.upiRupees || 0) > 0 ? 'upi' : 'cash',
            outstandingAfterPaise:
              aiOut.intent === 'credit_given'
                ? (cust?.balancePaise || 0) + amountPaise
                : Math.max(0, (cust?.balancePaise || 0) - amountPaise),
          },
        },
      };
    }

    if (aiOut.intent === 'record_expense') {
      return {
        provider: 'gemini',
        parsed: {
          intent: 'record_expense',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.9,
          needsClarification: aiOut.needsClarification,
          clarificationQuestion: aiOut.clarificationQuestion,
          summaryTitle: aiOut.summaryTitle,
          spokenResponse: aiOut.spokenResponse,
          expense: {
            category: aiOut.expenseCategory || 'Operations',
            description: aiOut.expenseDescription || transcript,
            amountPaise: toPaise(aiOut.totalRupees || 0),
            paymentMethod: (aiOut.upiRupees || 0) > 0 ? 'upi' : 'cash',
          },
        },
      };
    }

    if (aiOut.intent === 'gst_query') {
      const gst = calculateGSTInputOutputSummary(state.taxRecords);
      return {
        provider: 'gemini',
        parsed: {
          intent: 'gst_query',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning || 'Check GST tax and ITC summary',
          confidence: aiOut.confidence || 0.94,
          needsClarification: false,
          summaryTitle: 'GST & Input Tax Summary',
          spokenResponse:
            effectiveLang === 'en'
              ? `Output GST is ${formatINR(gst.outputTaxPaise)}, Input ITC is ${formatINR(gst.inputItcPaise)}, so net GST payable is ${formatINR(gst.netPayablePaise)}.`
              : `कुल आउटपुट जीएसटी ${formatINR(gst.outputTaxPaise)} और इनपुट आईटीसी ${formatINR(gst.inputItcPaise)} है, कुल देय जीएसटी ${formatINR(gst.netPayablePaise)} बनता है।`,
          queryResult: {
            headline: 'Net GST Payable',
            valueText: formatINR(gst.netPayablePaise),
            suggestedTab: 'tax',
            details: [
              `Output Tax: ${formatINR(gst.outputTaxPaise)}`,
              `Input ITC Credit: ${formatINR(gst.inputItcPaise)}`,
            ],
          },
        },
      };
    }

    if (aiOut.intent === 'cash_movement') {
      const amountPaise = toPaise(aiOut.totalRupees || 0);
      const movementType = aiOut.cashMovementType || 'withdrawal';
      return {
        provider: 'gemini',
        parsed: {
          intent: 'cash_movement',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.92,
          needsClarification: aiOut.needsClarification || amountPaise <= 0,
          clarificationQuestion: aiOut.clarificationQuestion,
          summaryTitle: aiOut.summaryTitle || 'Cash Drawer Entry',
          spokenResponse: aiOut.spokenResponse,
          cashMovement: {
            type: movementType,
            amountPaise,
            description: aiOut.cashMovementDescription || transcript,
          },
        },
      };
    }

    if (aiOut.intent === 'create_po') {
      const firstItem = aiOut.items?.[0];
      const product =
        (firstItem?.productId ? state.products.find((p) => p.id === firstItem.productId) : undefined) ||
        state.products.find((p) => p.name.toLowerCase().includes((firstItem?.productName || '').toLowerCase())) ||
        (conversationContext?.lastProductId
          ? state.products.find((p) => p.id === conversationContext.lastProductId)
          : undefined);
      if (product) {
        const qty = Math.max(1, Number(firstItem?.quantity) || product.minStockLevel || 10);
        return {
          provider: 'gemini',
          parsed: {
            intent: 'create_po',
            detectedLanguage: effectiveLang,
            detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
            translatedMeaning: aiOut.translatedMeaning,
            confidence: aiOut.confidence || 0.92,
            needsClarification: aiOut.needsClarification,
            clarificationQuestion: aiOut.clarificationQuestion,
            summaryTitle: aiOut.summaryTitle || `Purchase Order — ${product.name}`,
            spokenResponse: aiOut.spokenResponse,
            contextUpdate: { productId: product.id, productName: product.name },
            purchaseOrder: {
              supplierId: product.supplierId,
              supplierName: product.supplierName,
              productId: product.id,
              productName: product.name,
              quantity: qty,
              unit: product.unit,
              estimatedTotalPaise: Math.round(qty * product.purchasePricePaise),
            },
          },
        };
      }
    }

    if (aiOut.intent === 'add_customer') {
      const cname = (aiOut.newCustomerName || aiOut.customerName || '').trim();
      if (cname.length >= 2) {
        return {
          provider: 'gemini',
          parsed: {
            intent: 'add_customer',
            detectedLanguage: effectiveLang,
            detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
            translatedMeaning: aiOut.translatedMeaning,
            confidence: aiOut.confidence || 0.92,
            needsClarification: false,
            summaryTitle: aiOut.summaryTitle || `Add Customer — ${cname}`,
            spokenResponse: aiOut.spokenResponse,
            customerCreate: {
              name: cname,
              phone: aiOut.newCustomerPhone,
              creditLimitPaise: 300000,
            },
          },
        };
      }
    }

    if (aiOut.intent === 'create_reminder') {
      return {
        provider: 'gemini',
        parsed: {
          intent: 'create_reminder',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.9,
          needsClarification: aiOut.needsClarification,
          clarificationQuestion: aiOut.clarificationQuestion,
          summaryTitle: aiOut.summaryTitle,
          spokenResponse: aiOut.spokenResponse,
          reminder: {
            title: aiOut.reminderTitle || transcript,
            category: 'supplier_payment',
            dueAt: aiOut.reminderDueIso || new Date(Date.now() + 86400000).toISOString(),
            relatedName: aiOut.customerName,
            amountPaise: aiOut.totalRupees ? toPaise(aiOut.totalRupees) : undefined,
          },
        },
      };
    }

    if (aiOut.needsClarification || aiOut.intent === 'clarification_needed') {
      return {
        provider: 'gemini',
        parsed: {
          intent: 'clarification_needed',
          detectedLanguage: effectiveLang,
          detectedLanguageName: aiOut.detectedLanguageName || local.detectedLanguageName,
          translatedMeaning: aiOut.translatedMeaning,
          confidence: aiOut.confidence || 0.65,
          needsClarification: true,
          clarificationQuestion: aiOut.clarificationQuestion || aiOut.spokenResponse,
          summaryTitle: aiOut.summaryTitle || 'Clarification Needed',
          spokenResponse: aiOut.spokenResponse,
        },
      };
    }

    return { parsed: local, provider: 'local_deterministic' };
  } catch (err) {
    console.error('Gemini intent interpretation error:', err);
    return {
      parsed: local,
      provider: 'local_deterministic',
      warning: 'Cloud AI request failed; processed locally using deterministic rules.',
    };
  }
}
