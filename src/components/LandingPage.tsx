import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cloud,
  Mic,
  Package,
  ShieldCheck,
  TrendingUp,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import { formatINR } from '../shared/finance';
import { parseVoiceCommandLocally } from '../shared/voiceParser';

const SAMPLE_VOICE_PROMPTS = [
  {
    label: 'Hindi Split Sale',
    phrase: 'आज 1200 रुपये की बिक्री हुई, 800 रुपये नकद मिले और 400 रुपये यूपीआई से आए।',
  },
  {
    label: 'Stock Check',
    phrase: 'मेरे स्टॉक में कितनी मैगी बची है?',
  },
  {
    label: 'Khata Credit',
    phrase: 'रमेश को 500 रुपये उधार दिए।',
  },
  {
    label: 'Previous Month Profit',
    phrase: 'पिछले महीने कितने का मुनाफा हुआ?',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01. Speak Naturally',
    title: 'Hindi & English Voice AI',
    body: 'Tap the microphone and speak naturally in Hindi or English while serving customers at your counter.',
  },
  {
    step: '02. Review & Confirm',
    title: 'Zero Guesswork on Money',
    body: 'VyaaparAid understands meaning, remembers conversation context, checks customer & stock matches, and confirms before changing your books.',
  },
  {
    step: '03. Atomic Ledger Sync',
    title: 'Stock, Cash & Khata Updated',
    body: 'One confirmed command updates inventory, calculates COGS and GST, updates customer credit, and speaks back naturally.',
  },
];

export const LandingPage: React.FC = () => {
  const { state, enterApp, setActiveTab, firebaseUser, signInWithGoogle } = useStore();
  const [previewPhrase, setPreviewPhrase] = useState(SAMPLE_VOICE_PROMPTS[0].phrase);
  const prefersReducedMotion = useReducedMotion();
  const previewResult = state ? parseVoiceCommandLocally(previewPhrase, state, 'hi') : null;

  const reveal = (delay = 0) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 18 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 0.2 },
          transition: { duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="min-h-screen market-paper-bg text-[#242521]">
      {/* Market Awning Accent Trim */}
      <div className="h-2 w-full market-awning-stripe" aria-hidden="true" />

      {/* Top Navigation Contract: 3 clean zones (Brand — Nav — 1 Primary CTA) */}
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-8 border-b border-[#173F35]/10 px-6 py-4">
        <a
          href="#top"
          className="font-display text-2xl font-bold tracking-tight text-[#0C2923] whitespace-nowrap shrink-0"
        >
          VyaaparAid
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#242521]/80">
          <a href="#how-it-works" className="hover:text-[#173F35] transition-colors whitespace-nowrap shrink-0">
            How it works
          </a>
          <a href="#voice-demo" className="hover:text-[#173F35] transition-colors whitespace-nowrap shrink-0">
            Voice Demo
          </a>
          <a href="#capabilities" className="hover:text-[#173F35] transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#trust" className="hover:text-[#173F35] transition-colors whitespace-nowrap shrink-0">
            Sync &amp; Trust
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => enterApp(false)}
            className="rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923] transition-colors whitespace-nowrap shrink-0"
          >
            Open Digital Dukaan
          </button>
        </div>
      </header>

      {/* Hero Section with Animated Storefront & Live Voice AI Card */}
      <section id="top" className="mx-auto max-w-7xl px-6 pt-10 pb-16 lg:pt-14 lg:pb-20">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col justify-between lg:col-span-6"
          >
            <div>
              <p className="text-xs font-medium tracking-wide text-[#C65A3A]">
                Your Dukaan · Your Voice · Your Growth
              </p>
              <h1 className="mt-4 font-display text-[clamp(2.4rem,4.3vw,3.85rem)] leading-[1.06] font-semibold tracking-tight text-[#0C2923] text-balance">
                Your entire dukaan. Just one conversation away.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#242521]/80 sm:text-lg">
                Sales, stock, khata, GST Input Tax Credit, and a Hindi &amp; English smart voice agent — all operated
                naturally by speech while serving customers at your counter.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => enterApp(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#173F35] px-6 py-3.5 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] transition-colors whitespace-nowrap"
                >
                  Launch Guided Tour
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    enterApp(false);
                    setActiveTab('voice');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#173F35]/25 bg-[#EEE6D7]/70 px-6 py-3.5 text-sm font-semibold text-[#0C2923] hover:bg-[#EEE6D7] transition-colors whitespace-nowrap"
                >
                  <Mic className="h-4 w-4 text-[#C65A3A]" aria-hidden="true" />
                  Try Smart Microphone
                </button>
              </div>
            </div>

            {/* Clean unboxed proof row */}
            <div className="mt-10 grid grid-cols-3 gap-6 border-t border-[#173F35]/12 pt-6">
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0C2923] tabular-nums">2 Languages</p>
                <p className="mt-1 text-xs text-[#242521]/70">Hindi &amp; English voice</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0C2923] tabular-nums">Live Voice AI</p>
                <p className="mt-1 text-xs text-[#242521]/70">Context-aware ledger agent</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold text-[#0C2923] tabular-nums">100% Offline</p>
                <p className="mt-1 text-xs text-[#242521]/70">IndexedDB sync queue</p>
              </div>
            </div>
          </motion.div>

          {/* Right: Animated Storefront Visual + Floating Live Speech Extraction */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6"
          >
            <div className="relative h-full min-h-[380px] overflow-hidden rounded-2xl border border-[#173F35]/15 bg-[#EEE6D7]">
              <img
                src="/src/assets/images/annapurna_storefront_1795869677481.jpg"
                alt="Annapurna General Store neighborhood grocery counter with spices and ledger"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />

              {/* Top Animated Acoustic Listener Bar */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.25 }}
                className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="inline-flex items-center gap-2.5 rounded-xl border border-[#F8F5EE]/20 bg-[#0C2923]/90 px-3.5 py-2 text-xs font-medium text-[#F8F5EE]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#C65A3A] text-white">
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span>Smart Mic Active · Hindi &amp; English</span>
                  <span className="flex h-4 items-center gap-0.5 pl-1" aria-hidden="true">
                    {[
                      '[animation-delay:0ms]',
                      '[animation-delay:160ms]',
                      '[animation-delay:320ms]',
                      '[animation-delay:480ms]',
                      '[animation-delay:240ms]',
                    ].map((delayClass, idx) => (
                      <span
                        key={idx}
                        className={`h-3.5 w-0.5 rounded-full bg-[#E8A83E] ${
                          prefersReducedMotion ? '' : `animate-vyaapar-wave ${delayClass}`
                        }`}
                      />
                    ))}
                  </span>
                </div>

                <span className="rounded-xl bg-[#F8F5EE]/95 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#173F35]">
                  ₹1,200 Reconciled
                </span>
              </motion.div>

              {/* Bottom Animated Spoken Command Overlay */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.35 }}
                className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0C2923]/95 via-[#0C2923]/75 to-transparent p-6 text-[#F8F5EE]"
              >
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="max-w-md">
                    <p className="text-xs font-medium text-[#E8A83E]">
                      Starter Store · Annapurna General Store
                    </p>
                    <p className="mt-1 text-sm font-medium text-[#F8F5EE]">
                      &ldquo;आज 1200 रुपये की बिक्री हुई, 800 रुपये नकद मिले और 400 रुपये यूपीआई से आए।&rdquo;
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#F8F5EE]/20 bg-[#173F35]/90 px-3.5 py-2 font-mono text-xs text-[#E8A83E] tabular-nums">
                    Cash ₹800 · UPI ₹400
                  </div>
                </div>
              </motion.div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Interactive Voice-First Demonstration */}
      <section id="voice-demo" className="border-y border-[#173F35]/10 bg-[#EEE6D7]/55 py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <motion.div {...reveal(0)} className="lg:col-span-5">
              <p className="text-xs font-medium text-[#C65A3A]">Voice-First Architecture</p>
              <h2 className="mt-2 font-display text-3xl font-semibold text-[#0C2923] text-balance">
                Speak naturally. VyaaparAid handles the accounting.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#242521]/80">
                Select any real shopkeeper command below to see how VyaaparAid detects language, extracts items, payment splits,
                stock inquiries, and khata updates deterministically before asking confirmation.
              </p>

              <div className="mt-6 flex flex-col gap-2">
                {SAMPLE_VOICE_PROMPTS.map((item) => {
                  const active = previewPhrase === item.phrase;
                  return (
                    <motion.button
                      key={item.label}
                      type="button"
                      whileHover={prefersReducedMotion ? undefined : { x: 4 }}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
                      onClick={() => setPreviewPhrase(item.phrase)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                        active
                          ? 'border-[#173F35] bg-[#173F35] text-[#F8F5EE]'
                          : 'border-[#173F35]/15 bg-[#F8F5EE] text-[#242521] hover:bg-white'
                      }`}
                    >
                      <span className="truncate pr-3 font-medium">{item.phrase}</span>
                      <span
                        className={`shrink-0 text-xs ${active ? 'text-[#E8A83E]' : 'text-[#242521]/60'}`}
                      >
                        {item.label}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>

            <motion.div {...reveal(0.1)} className="lg:col-span-7">
              <motion.div
                key={previewPhrase}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#173F35]/10 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#173F35] text-[#F8F5EE]">
                      <Mic className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs text-[#242521]/65">VyaaparAid AI · Live Extraction Preview</p>
                      <p className="font-semibold text-[#0C2923]">{previewResult?.summaryTitle || 'Analyzing...'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-5 items-center gap-0.5" aria-hidden="true">
                      {[
                        '[animation-delay:0ms]',
                        '[animation-delay:150ms]',
                        '[animation-delay:300ms]',
                        '[animation-delay:450ms]',
                        '[animation-delay:220ms]',
                        '[animation-delay:380ms]',
                      ].map((delayClass, idx) => (
                        <span
                          key={idx}
                          className={`h-4 w-0.5 rounded-full bg-[#C65A3A] ${
                            prefersReducedMotion ? '' : `animate-vyaapar-wave ${delayClass}`
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-xs text-[#173F35]">
                      Language: {previewResult?.detectedLanguageName || previewResult?.detectedLanguage.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl bg-[#EEE6D7]/60 p-4">
                    <p className="text-xs text-[#242521]/65">Spoken Input</p>
                    <p className="mt-1.5 text-sm font-medium text-[#0C2923]">&ldquo;{previewPhrase}&rdquo;</p>
                  </div>

                  <div className="rounded-xl bg-white p-4 border border-[#173F35]/10">
                    <p className="text-xs text-[#242521]/65">Structured Action</p>
                    {previewResult?.sale && (
                      <div className="mt-1.5 space-y-1 font-mono text-sm tabular-nums">
                        <p className="font-semibold text-[#173F35]">
                          Total: {formatINR(previewResult.sale.totalPaise || 0)}
                        </p>
                        <p className="text-xs text-[#242521]/75">
                          Cash {formatINR(previewResult.sale.cashPaise)} · UPI {formatINR(previewResult.sale.upiPaise)}
                        </p>
                      </div>
                    )}
                    {previewResult?.stock && (
                      <div className="mt-1.5 space-y-1 font-mono text-sm tabular-nums">
                        <p className="font-semibold text-[#173F35]">
                          {previewResult.stock.productName}: +{previewResult.stock.quantity} {previewResult.stock.unit}
                        </p>
                        <p className="text-xs text-[#242521]/75">
                          {previewResult.stock.currentQuantity} → {previewResult.stock.updatedQuantity} {previewResult.stock.unit}
                        </p>
                      </div>
                    )}
                    {previewResult?.credit && (
                      <div className="mt-1.5 space-y-1 font-mono text-sm tabular-nums">
                        <p className="font-semibold text-[#C65A3A]">
                          {previewResult.credit.customerName}: +{formatINR(previewResult.credit.amountPaise)}
                        </p>
                        <p className="text-xs text-[#242521]/75">
                          New Khata: {formatINR(previewResult.credit.outstandingAfterPaise || 0)}
                        </p>
                      </div>
                    )}
                    {previewResult?.queryResult && (
                      <div className="mt-1.5 space-y-1 font-mono text-sm tabular-nums">
                        <p className="font-semibold text-[#173F35]">
                          {previewResult.queryResult.headline}: {previewResult.queryResult.valueText}
                        </p>
                        <p className="text-xs text-[#242521]/75">{previewResult.queryResult.details[0]}</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#D8E8D8]/60 px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-[#0C2923]">
                    <Volume2 className="h-4 w-4 text-[#173F35]" aria-hidden="true" />
                    <span>{previewResult?.spokenResponse}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => enterApp(true)}
                    className="rounded-lg bg-[#173F35] px-3.5 py-1.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923] whitespace-nowrap"
                  >
                    Try Live in App
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-6 py-16">
        <motion.div {...reveal(0)} className="max-w-2xl">
          <p className="text-xs font-medium text-[#C65A3A]">Built for Counter Speed</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-[#0C2923]">
            From spoken sentence to reconciled books in three steps.
          </h2>
        </motion.div>

        <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
          {WORKFLOW_STEPS.map((item, idx) => (
            <motion.div
              key={item.step}
              {...reveal(idx * 0.08)}
              className="border-t border-[#173F35]/15 pt-5"
            >
              <p className="font-mono text-xs font-semibold text-[#C65A3A]">{item.step}</p>
              <h3 className="mt-2 font-display text-xl font-semibold text-[#0C2923]">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#242521]/75">{item.body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Capabilities Asymmetric Grid */}
      <section id="capabilities" className="mx-auto max-w-7xl px-6 pb-16">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <motion.div
            {...reveal(0)}
            className="overflow-hidden rounded-2xl border border-[#173F35]/15 bg-white lg:col-span-7"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 h-full">
              <div className="p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-[#173F35]">
                    <Package className="h-5 w-5" aria-hidden="true" />
                    <span className="text-xs font-semibold">Smart Inventory &amp; Reorder</span>
                  </div>
                  <h3 className="mt-3 font-display text-2xl font-semibold text-[#0C2923]">
                    Never run out of sugar, oil, or milk before the weekend rush.
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#242521]/75">
                    Real-time stock health across 50+ grocery items, expiry warnings, and velocity-based supplier purchase order suggestions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => enterApp(true)}
                  className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#173F35] hover:underline"
                >
                  Inspect Inventory Engine <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-[240px]">
                <img
                  src="/src/assets/images/market_spice_produce_1795867015753.jpg"
                  alt="Aged basmati rice, turmeric, red lentils, cardamom, and mustard oil"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </motion.div>

          <motion.div
            {...reveal(0.1)}
            className="flex flex-col justify-between rounded-2xl border border-[#173F35]/15 bg-[#173F35] p-6 text-[#F8F5EE] lg:col-span-5"
          >
            <div>
              <div className="flex items-center gap-2 text-[#E8A83E]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
                <span className="text-xs font-semibold">Digital Khata &amp; Cashbook</span>
              </div>
              <h3 className="mt-3 font-display text-2xl font-semibold">
                Every rupee of udhar and galla cash accounted for.
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#D8E8D8]">
                Track customer credit separately from cash received, record partial repayments by voice, and run
                end-of-day cash closing that catches drawer discrepancies honestly.
              </p>
            </div>
            <div className="mt-6 flex items-center gap-4 border-t border-[#F8F5EE]/15 pt-4 text-xs text-[#D8E8D8]">
              <span>Integer-paise arithmetic</span>
              <span aria-hidden="true">·</span>
              <span>Append-only audit trail</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Storefront Showcase & Trust */}
      <section id="trust" className="border-t border-[#173F35]/10 bg-[#EEE6D7]/60 py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <motion.div {...reveal(0)} className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5">
                  <WifiOff className="h-5 w-5 text-[#C65A3A]" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-xl font-semibold text-[#0C2923]">Offline-First PWA</h3>
                  <p className="mt-2 text-sm text-[#242521]/75">
                    Network drop in the bazaar? Record cash sales, expenses, and khata locally in IndexedDB with idempotent sync when signal returns.
                  </p>
                </motion.div>
                <motion.div {...reveal(0.06)} className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5">
                  <TrendingUp className="h-5 w-5 text-[#173F35]" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-xl font-semibold text-[#0C2923]">Deterministic P&amp;L</h3>
                  <p className="mt-2 text-sm text-[#242521]/75">
                    Revenue, COGS, Gross Profit, and Net Operating Profit computed with exact integer paise math—never hallucinated by an LLM.
                  </p>
                </motion.div>
                <motion.div {...reveal(0.12)} className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5">
                  <ShieldCheck className="h-5 w-5 text-[#173F35]" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-xl font-semibold text-[#0C2923]">Privacy &amp; Audit Control</h3>
                  <p className="mt-2 text-sm text-[#242521]/75">
                    Zero UPI PINs or OTPs stored. Full JSON data export, voice transcript deletion, and reversal-based transaction corrections.
                  </p>
                </motion.div>
                <motion.div {...reveal(0.18)} className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5">
                  <CheckCircle2 className="h-5 w-5 text-[#173F35]" aria-hidden="true" />
                  <h3 className="mt-3 font-display text-xl font-semibold text-[#0C2923]">Real-Time Cloud Sync</h3>
                  <p className="mt-2 text-sm text-[#242521]/75">
                    Sign in with Google to back up products, sales, khata, and GST records seamlessly across devices — or start a fresh blank store anytime.
                  </p>
                </motion.div>
              </div>
            </div>

            <motion.div
              {...reveal(0.12)}
              className="rounded-2xl border border-[#173F35]/15 bg-[#F8F5EE] p-6 lg:col-span-5"
            >
              <div className="flex items-center gap-4">
                <img
                  src="/src/assets/images/store_owner_avatar.jpg"
                  alt="Arvind Patel of Annapurna General Store"
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-2xl object-cover border border-[#173F35]/15"
                />
                <div>
                  <p className="text-xs font-medium text-[#C65A3A]">Starter Sample Business</p>
                  <h3 className="font-display text-xl font-semibold text-[#0C2923]">Annapurna General Store</h3>
                  <p className="text-xs text-[#242521]/70">Arvind Patel · Navrangpura, Ahmedabad</p>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[#242521]/80">
                Launch the guided interactive tour with 50 SKUs and 30 days of records, or switch to your own real
                cloud-synced blank shop from Settings in one tap.
              </p>

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => enterApp(true)}
                  className="w-full rounded-xl bg-[#173F35] py-3.5 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] transition-colors"
                >
                  Launch Guided Tour
                </button>
                <button
                  type="button"
                  onClick={() => (firebaseUser ? enterApp(false) : signInWithGoogle())}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#173F35]/20 bg-white py-2.5 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7] transition-colors"
                >
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                  {firebaseUser ? `Synced as ${firebaseUser.email}` : 'Connect Google Cloud Sync'}
                </button>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#173F35]/10 bg-[#F8F5EE] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 sm:flex-row text-xs text-[#242521]/70">
          <p>
            <strong className="font-semibold text-[#0C2923]">VyaaparAid</strong> · Voice-first retail accounting,
            inventory, and digital khata for local merchants.
          </p>
          <p>Sample data powered by Annapurna General Store starter ledger</p>
        </div>
      </footer>
    </div>
  );
};
