import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Database,
  Download,
  FilePlus2,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
} from 'lucide-react';
import { useStore } from '../lib/StoreContext';
import type { LanguagePreference } from '../shared/types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsView: React.FC = () => {
  const {
    state,
    firebaseUser,
    cloudSynced,
    cloudSyncing,
    cloudStats,
    signInWithGoogle,
    signOutCloud,
    syncToCloudNow,
    updateSettings,
    resetDemo,
    startBlankStore,
    clearVoiceHistory,
  } = useStore();

  const [shopName, setShopName] = useState(state?.shop.name || '');
  const [ownerName, setOwnerName] = useState(state?.shop.ownerName || '');
  const [phone, setPhone] = useState(state?.shop.phone || '');
  const [gstin, setGstin] = useState(state?.shop.gstin || '');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmBlank, setConfirmBlank] = useState(false);

  useEffect(() => {
    if (state?.shop) {
      setShopName(state.shop.name);
      setOwnerName(state.shop.ownerName);
      setPhone(state.shop.phone);
      setGstin(state.shop.gstin);
    }
  }, [state?.shop]);

  if (!state) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({ name: shopName, ownerName, phone, gstin });
  };

  const usedPercent = cloudStats
    ? Math.min(100, Math.max(0.1, (cloudStats.estimatedBytes / cloudStats.freeTierMaxBytes) * 100))
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#0C2923]">
          Shop Settings, Cloud Database &amp; Language
        </h2>
        <p className="text-xs text-[#242521]/70">
          Configure Hindi/English voice language, free 1 GiB Firebase Firestore cloud sync, and store data controls
        </p>
      </div>

      {/* Firebase Cloud Database & Storage Card */}
      <div className="rounded-2xl border border-[#173F35]/15 bg-[#173F35] p-6 text-[#F8F5EE]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#E8A83E]">
              <Database className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-semibold">Cloud Database · Firebase Firestore (1 GiB Free Tier)</span>
            </div>
            <h3 className="font-display text-xl font-semibold">
              {firebaseUser ? `Synced as ${firebaseUser.email}` : 'Connect Google Account for Real-Time Cloud Backup'}
            </h3>
            <p className="text-xs text-[#D8E8D8] max-w-2xl">
              {firebaseUser
                ? 'Your inventory, sales, khata customers, and tax ledger are partitioned securely in Firebase Firestore with automatic real-time sync.'
                : 'Uses the free Firebase Spark tier (1 GiB stored data, partitioned subcollections). Sign in with Google to sync across devices.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {firebaseUser ? (
              <>
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => syncToCloudNow()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E8A83E] px-4 py-2.5 text-xs font-semibold text-[#0C2923] hover:bg-[#eab354] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {cloudSyncing ? 'Syncing…' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  onClick={() => signOutCloud()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#F8F5EE]/25 px-3.5 py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={() => signInWithGoogle()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E8A83E] px-5 py-3 text-xs font-semibold text-[#0C2923] hover:bg-[#eab354] disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Sign In with Google (Free 1 GiB Cloud)
              </button>
            )}
          </div>
        </div>

        {cloudStats && (
          <div className="mt-5 rounded-xl bg-[#0C2923]/70 p-4 border border-[#F8F5EE]/10">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#D8E8D8]">
                <Cloud className="h-3.5 w-3.5 text-[#E8A83E]" aria-hidden="true" />
                {cloudSynced ? 'Live Cloud Sync Active' : 'Local Ledger Footprint (Ready for Cloud Sync)'}
              </span>
              <span className="font-mono text-[#F8F5EE] tabular-nums">
                {cloudStats.totalDocuments} cloud docs · {formatBytes(cloudStats.estimatedBytes)} / 1.00 GB Free Quota (
                {usedPercent.toFixed(3)}%)
              </span>
            </div>
            <svg
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              role="progressbar"
              aria-label="Firebase cloud storage usage percentage"
              aria-valuenow={Math.round(Math.min(100, Math.max(1.5, usedPercent)))}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-2 h-2 w-full rounded-full overflow-hidden block"
            >
              <rect width="100" height="8" rx="4" fill="#1F4D42" />
              <rect width={Math.min(100, Math.max(1.5, usedPercent))} height="8" rx="4" fill="#E8A83E" />
            </svg>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Shop Profile & Language */}
        <form onSubmit={handleSaveProfile} className="rounded-2xl border border-[#173F35]/12 bg-white p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center gap-4 border-b border-[#173F35]/10 pb-4">
            <img
              src={state.shop.avatarUrl}
              alt={state.shop.ownerName}
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-2xl object-cover border border-[#173F35]/15"
            />
            <div>
              <h3 className="font-display text-xl font-semibold text-[#0C2923]">{state.shop.name}</h3>
              <p className="text-xs text-[#242521]/65">
                {state.shop.address}, {state.shop.city}
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#0C2923] mb-2">Voice &amp; Receipt Preferred Language</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['hi', 'हिन्दी (Hindi)'],
                  ['en', 'English'],
                ] as Array<[LanguagePreference, string]>
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => updateSettings({ language: code })}
                  className={`rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                    state.shop.language === code
                      ? 'bg-[#173F35] text-[#F8F5EE]'
                      : 'border border-[#173F35]/15 bg-[#F8F5EE] text-[#242521]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="set-shop-name" className="block text-xs text-[#242521]/70">
                Shop Name
              </label>
              <input
                id="set-shop-name"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-owner" className="block text-xs text-[#242521]/70">
                Owner Name
              </label>
              <input
                id="set-owner"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-phone" className="block text-xs text-[#242521]/70">
                Phone
              </label>
              <input
                id="set-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-gstin" className="block text-xs text-[#242521]/70">
                GSTIN
              </label>
              <input
                id="set-gstin"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#173F35]/15 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-[#173F35] px-5 py-2.5 text-xs font-semibold text-[#F8F5EE] hover:bg-[#0C2923]"
          >
            Save Shop Profile
          </button>
        </form>

        {/* Privacy, Backup, Blank Store & Sample Reset */}
        <div className="rounded-2xl border border-[#173F35]/12 bg-[#F8F5EE] p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#173F35]/10 pb-3">
            <Shield className="h-5 w-5 text-[#173F35]" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold text-[#0C2923]">Data Control &amp; Store Setup</h3>
          </div>

          <p className="text-xs leading-relaxed text-[#242521]/75">
            VyaaparAid never stores UPI PINs, OTPs, or banking passwords. Raw audio clips are never retained on disk
            after transcription.
          </p>

          <a
            href="/api/export"
            download="vyaaparaid-store-backup.json"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#173F35]/20 bg-white py-2.5 text-xs font-semibold text-[#0C2923] hover:bg-[#EEE6D7]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export Full Shop Data (JSON)
          </a>

          <button
            type="button"
            onClick={() => clearVoiceHistory()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#173F35]/20 bg-white py-2.5 text-xs font-semibold text-[#0C2923] hover:bg-[#EEE6D7]"
          >
            <Trash2 className="h-4 w-4 text-[#C65A3A]" aria-hidden="true" />
            Clear Voice Transcript History ({state.voiceHistory.length})
          </button>

          {/* Start Blank Real Store */}
          <div className="border-t border-[#173F35]/10 pt-4">
            <p className="text-xs font-semibold text-[#0C2923]">Start Your Own Blank Store</p>
            <p className="mt-1 text-xs text-[#242521]/70">
              Clear all sample entries and begin with an empty ledger using your shop name above.
            </p>
            {!confirmBlank ? (
              <button
                type="button"
                onClick={() => setConfirmBlank(true)}
                className="mt-2.5 w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#173F35]/25 bg-white py-2.5 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7]"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                Start Blank Real Store
              </button>
            ) : (
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmBlank(false)}
                  className="flex-1 rounded-xl border border-[#173F35]/20 bg-white py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await startBlankStore(shopName, ownerName);
                    setConfirmBlank(false);
                  }}
                  className="flex-1 rounded-xl bg-[#173F35] py-2 text-xs font-semibold text-white"
                >
                  Confirm Blank Store
                </button>
              </div>
            )}
          </div>

          {/* Restore Starter Sample Data */}
          <div className="border-t border-[#173F35]/10 pt-4">
            <p className="text-xs font-semibold text-[#0C2923]">Restore Starter Sample Data</p>
            <p className="mt-1 text-xs text-[#242521]/70">
              Reset to Annapurna General Store sample dataset (50 products, 15 customers, 5 suppliers, 30 days of records).
            </p>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="mt-2.5 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C65A3A] py-2.5 text-xs font-semibold text-white hover:opacity-95"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reset Starter Sample Data
              </button>
            ) : (
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 rounded-xl border border-[#173F35]/20 bg-white py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await resetDemo();
                    setConfirmReset(false);
                  }}
                  className="flex-1 rounded-xl bg-[#C65A3A] py-2 text-xs font-semibold text-white"
                >
                  Confirm Reset
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
