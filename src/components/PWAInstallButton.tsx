import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="w-full h-9 px-3 rounded-lg bg-devfest-green hover:bg-devfest-green/90 text-black text-xs font-mono font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>PASANG PWA</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full h-9 px-3 rounded-lg border border-surface-border bg-surface-container-high hover:bg-surface-border text-slate-200 text-xs font-mono inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0 text-devfest-green" />
          <span>Pasang di iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-surface-container border border-surface-border rounded-xl max-w-sm w-full p-6">
              <h3 className="font-display text-base font-bold text-white">Pasang di iPhone / iPad</h3>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                1. Ketuk ikon <strong className="text-white">Bagikan (Share)</strong> pada bilah Safari.<br />
                2. Gulir ke bawah lalu pilih <strong className="text-white">Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full h-10 rounded-lg bg-surface-container-high hover:bg-surface-border border border-surface-border text-slate-200 text-xs font-mono font-bold cursor-pointer"
              >
                TUTUP
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
