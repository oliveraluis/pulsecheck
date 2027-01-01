import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Instalar</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Instalar</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-lg bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Instalar PulseCheck en iOS
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
                  aria-label="Cerrar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">1.</span>
                  <span>
                    Pulsa el ícono <Share className="inline h-3.5 w-3.5 mx-0.5" /> <strong>Compartir</strong> en Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">2.</span>
                  <span>
                    Selecciona <strong>Añadir a pantalla de inicio</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-md bg-[#0052CC] dark:bg-[#579DFF] py-2 text-sm font-medium text-white dark:text-[#1D2125]"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
