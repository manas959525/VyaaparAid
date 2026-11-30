import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  ClipboardList,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  Home,
  Menu,
  Mic,
  Package,
  ReceiptIndianRupee,
  Settings,
  ShoppingBag,
  Store,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { AppTab, useStore } from '../lib/StoreContext';
import { PWAInstallButton } from './PWAInstallButton';
import { VoiceAssistantView } from './VoiceAssistantView';
import { CashbookView } from '../views/CashbookView';
import { DailyLogView } from '../views/DailyLogView';
import { DashboardView } from '../views/DashboardView';
import { GrowthMarketingView } from '../views/GrowthMarketingView';
import { InventoryView } from '../views/InventoryView';
import { KhataView } from '../views/KhataView';
import { PurchasesMarketplaceView } from '../views/PurchasesMarketplaceView';
import { RemindersView } from '../views/RemindersView';
import { ReportsView } from '../views/ReportsView';
import { SalesView } from '../views/SalesView';
import { SettingsView } from '../views/SettingsView';
import { TaxRecordsView } from '../views/TaxRecordsView';

interface NavItem {
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'voice', label: 'Voice Assistant', icon: Mic },
  { id: 'sales', label: 'Sales', icon: ReceiptIndianRupee },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'khata', label: 'Khata', icon: BookOpen },
  { id: 'cashbook', label: 'Cashbook', icon: Wallet },
  { id: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { id: 'marketplace', label: 'Marketplace', icon: Store },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'tax', label: 'Tax Records', icon: FileSpreadsheet },
  { id: 'daily_log', label: 'Daily Log', icon: ClipboardList },
  { id: 'growth', label: 'Growth', icon: Award },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC = () => {
  const {
    state,
    activeTab,
    setActiveTab,
    effectiveOnline,
    pendingQueue,
    syncNow,
    firebaseUser,
    cloudSynced,
    cloudSyncing,
    signInWithGoogle,
    updateSettings,
    exitToLanding,
    toast,
  } = useStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [queuedVoicePrompt, setQueuedVoicePrompt] = useState<string | null>(null);

  if (!state) return null;

  const triggerVoiceCommand = (cmd?: string) => {
    if (cmd) setQueuedVoicePrompt(cmd);
    setActiveTab('voice');
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen market-paper-bg text-[#242521] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col bg-[#173F35] text-[#F8F5EE] border-r border-[#0C2923]">
        <div className="p-5 border-b border-[#F8F5EE]/10">
          <button
            type="button"
            onClick={exitToLanding}
            className="font-display text-2xl font-bold tracking-tight text-[#F8F5EE] hover:text-[#E8A83E] transition-colors text-left"
          >
            VyaaparAid
          </button>
          <p className="mt-1 text-[11px] text-[#D8E8D8]">
            {state.shop.name} {state.shop.isDemo ? '· Starter Sample' : ''}
          </p>
        </div>

        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0C2923] text-[#E8A83E]'
                    : 'text-[#F8F5EE]/85 hover:bg-[#0C2923]/60 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#F8F5EE]/10 space-y-2.5">
          <PWAInstallButton variant="sidebar" />
          <div className="flex items-center gap-3">
            <img
              src={state.shop.avatarUrl}
              alt={state.shop.ownerName}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-xl object-cover border border-[#F8F5EE]/20"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#F8F5EE]">{state.shop.ownerName}</p>
              <p className="truncate text-[11px] text-[#D8E8D8]">{state.shop.city}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-6">
        {/* Top Bar (compact 52px on mobile) */}
        <header className="sticky top-0 z-30 flex h-13 lg:h-16 items-center justify-between gap-4 border-b border-[#173F35]/10 bg-[#F8F5EE]/95 backdrop-blur-sm px-4 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-lg font-bold text-[#0C2923] whitespace-nowrap">
              VyaaparAid
            </span>
            <h1 className="hidden lg:block font-display text-xl font-semibold text-[#0C2923] truncate">
              {activeNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {(!effectiveOnline || pendingQueue.length > 0) && (
              <button
                type="button"
                onClick={() => (effectiveOnline ? syncNow() : setActiveTab('cashbook'))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65A3A] px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap"
              >
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                {effectiveOnline ? `Sync ${pendingQueue.length}` : `Offline (${pendingQueue.length})`}
              </button>
            )}

            <button
              type="button"
              onClick={() => (firebaseUser ? setActiveTab('settings') : signInWithGoogle())}
              className={`hidden md:inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                cloudSynced
                  ? 'border-[#173F35]/20 bg-[#D8E8D8]/70 text-[#0C2923]'
                  : 'border-[#173F35]/20 bg-white text-[#173F35] hover:bg-[#EEE6D7]'
              }`}
              title={firebaseUser ? `Synced as ${firebaseUser.email}` : 'Connect Google Cloud Sync'}
            >
              {cloudSynced ? (
                <Cloud className="h-3.5 w-3.5 text-[#173F35]" aria-hidden="true" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-[#C65A3A]" aria-hidden="true" />
              )}
              <span>
                {cloudSyncing
                  ? 'Syncing…'
                  : cloudSynced
                    ? 'Cloud Synced'
                    : 'Connect Cloud DB'}
              </span>
            </button>

            <div className="hidden sm:flex items-center gap-1 rounded-xl bg-[#EEE6D7] p-1">
              {(['hi', 'en'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => updateSettings({ language: lang })}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    state.shop.language === lang ? 'bg-[#173F35] text-white' : 'text-[#242521]'
                  }`}
                >
                  {lang === 'hi' ? 'हिंदी' : 'EN'}
                </button>
              ))}
            </div>

            <div className="hidden sm:block">
              <PWAInstallButton variant="header" />
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('voice')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#173F35] px-3.5 py-2 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923] whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
              <span>Voice AI</span>
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 lg:px-8 lg:py-7">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0.92, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0.92 }}
              transition={{ duration: 0.1 }}
            >
              {activeTab === 'home' && <DashboardView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'voice' && (
                <VoiceAssistantView
                  initialPrompt={queuedVoicePrompt}
                  onConsumedPrompt={() => setQueuedVoicePrompt(null)}
                />
              )}
              {activeTab === 'sales' && <SalesView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'inventory' && <InventoryView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'khata' && <KhataView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'cashbook' && <CashbookView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'purchases' && <PurchasesMarketplaceView mode="purchases" />}
              {activeTab === 'marketplace' && <PurchasesMarketplaceView mode="marketplace" />}
              {activeTab === 'reports' && <ReportsView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'reminders' && <RemindersView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'tax' && <TaxRecordsView />}
              {activeTab === 'daily_log' && <DailyLogView onTriggerVoiceCommand={triggerVoiceCommand} />}
              {activeTab === 'growth' && <GrowthMarketingView />}
              {activeTab === 'settings' && <SettingsView />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Thumb-Zone Bottom Tab Bar (64px height, total sticky <= 15% of 844px) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 items-center h-16 border-t border-[#173F35]/15 bg-[#F8F5EE]/95 backdrop-blur-md px-1"
      >
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'home' ? 'text-[#173F35] font-semibold' : 'text-[#242521]/65'
          }`}
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          <span className="text-[10px] mt-0.5">Home</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'sales' ? 'text-[#173F35] font-semibold' : 'text-[#242521]/65'
          }`}
        >
          <ReceiptIndianRupee className="h-5 w-5" aria-hidden="true" />
          <span className="text-[10px] mt-0.5">Sales</span>
        </button>

        <button
          type="button"
          aria-label="Open VyaaparAid Voice Assistant"
          onClick={() => setActiveTab('voice')}
          className="flex flex-col items-center justify-center"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#173F35] text-[#E8A83E] shadow-md">
            <Mic className="h-5 w-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('khata')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'khata' ? 'text-[#173F35] font-semibold' : 'text-[#242521]/65'
          }`}
        >
          <BookOpen className="h-5 w-5" aria-hidden="true" />
          <span className="text-[10px] mt-0.5">Khata</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-[#242521]/65"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span className="text-[10px] mt-0.5">More</span>
        </button>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/50 flex justify-end" role="dialog" aria-modal="true">
          <div className="w-72 bg-[#173F35] text-[#F8F5EE] h-full flex flex-col p-4">
            <div className="flex items-center justify-between border-b border-[#F8F5EE]/15 pb-3">
              <span className="font-display text-xl font-bold">All Modules</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg hover:bg-[#0C2923]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      activeTab === item.id ? 'bg-[#0C2923] text-[#E8A83E]' : 'text-[#F8F5EE]'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Always-Accessible Desktop Floating Smart Mic Launcher */}
      {activeTab !== 'voice' && (
        <button
          type="button"
          onClick={() => setActiveTab('voice')}
          aria-label="Open VyaaparAid Smart Voice Microphone"
          className="hidden lg:inline-flex fixed bottom-6 right-6 z-40 items-center gap-2.5 rounded-full bg-[#173F35] px-4 py-3 text-xs font-semibold text-[#F8F5EE] shadow-lg border border-[#E8A83E]/40 hover:bg-[#0C2923] hover:scale-[1.03] transition-all"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E8A83E] text-[#0C2923]">
            <Mic className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Ask VyaaparAid Mic</span>
        </button>
      )}

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-20 right-4 lg:right-6 z-50 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg ${
            toast.tone === 'error'
              ? 'bg-[#C65A3A] text-white'
              : toast.tone === 'info'
                ? 'bg-[#E8A83E] text-[#0C2923]'
                : 'bg-[#173F35] text-[#F8F5EE]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
