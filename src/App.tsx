import React from 'react';
import { MotionConfig } from 'motion/react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { StoreProvider, useStore } from './lib/StoreContext';

const RootRouter: React.FC = () => {
  const { loading, error, showLanding, refreshState } = useStore();

  if (loading) {
    return (
      <div className="min-h-screen market-paper-bg flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <p className="font-display text-3xl font-semibold text-[#0C2923]">VyaaparAid</p>
          <p className="text-sm text-[#242521]/70">Opening your digital store ledger…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen market-paper-bg flex items-center justify-center p-6">
        <div className="max-w-sm rounded-2xl border border-[#C65A3A]/30 bg-white p-6 text-center space-y-3">
          <h2 className="font-display text-xl font-semibold text-[#0C2923]">Unable to load store</h2>
          <p className="text-xs text-[#242521]/75">{error}</p>
          <button
            type="button"
            onClick={() => refreshState()}
            className="rounded-xl bg-[#173F35] px-4 py-2 text-xs font-semibold text-[#F8F5EE]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return showLanding ? <LandingPage /> : <AppShell />;
};

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <StoreProvider>
          <RootRouter />
        </StoreProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
