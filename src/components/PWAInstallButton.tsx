import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'sidebar' | 'header' }> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'sidebar'
            ? 'w-full flex items-center justify-center gap-2 rounded-xl bg-[#E8A83E] px-3 py-2 text-xs font-semibold text-[#0C2923] hover:bg-[#eab354] transition-colors whitespace-nowrap shrink-0'
            : 'flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-[#F8F5EE] px-3 py-1.5 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7] transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 rounded-xl border border-[#173F35]/20 bg-[#F8F5EE] px-3 py-1.5 text-xs font-semibold text-[#173F35] hover:bg-[#EEE6D7] transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-2xl bg-[#F8F5EE] p-6 border border-[#173F35]/15 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-[#0C2923]">Install VyaaparAid on iOS</h3>
                <button
                  type="button"
                  aria-label="Close install instructions"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-[#242521]/70 hover:bg-[#EEE6D7]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[#242521]/80 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong> for offline dukaan access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#173F35] py-2.5 text-sm font-semibold text-[#F8F5EE] hover:bg-[#0C2923] transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
