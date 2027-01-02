import React from 'react';
import { ArrowLeft, Globe, Moon, Sun } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { tenantSubdomainUrl } from '../lib/tenantSeed';
import type { ConsultoraTenant } from '../types';
import { KaypiLogoMark } from './KaypiLogoMark';

interface TenantNotFoundViewProps {
  requestedSlug: string;
  tenants: ConsultoraTenant[];
  darkMode: boolean;
  onToggleTheme: () => void;
  onGoHome: (prefillSlug?: string) => void;
  onSelectTenant: (tenantId: string) => void;
}

export const TenantNotFoundView: React.FC<TenantNotFoundViewProps> = ({
  requestedSlug,
  tenants,
  darkMode,
  onToggleTheme,
  onGoHome,
  onSelectTenant,
}) => {
  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#1D2125] text-[#172B4D] dark:text-[#B6C2CF] flex flex-col">
      <header className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]">
        <div className="mx-auto max-w-6xl px-5 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onGoHome()}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#172B4D] dark:text-[#F1F5F9] whitespace-nowrap shrink-0"
          >
            <KaypiLogoMark size="md" />
            <span>{APP_CONFIG.appName}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
            aria-label="Cambiar tema claro u oscuro"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-5">
        <div className="w-full max-w-lg rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-7 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-mono text-[#DE350B] dark:text-[#F87168]">
              Subdominio no encontrado
            </p>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
              {tenantSubdomainUrl(requestedSlug)} aún no está activo.
            </h1>
            <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#8C9BAB]">
              Es posible que el nombre tenga un error de escritura o que la consultora todavía no haya sido dada de alta en el Backoffice de {APP_CONFIG.appName}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onGoHome()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[40px]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Ir a la página principal
            </button>
            <button
              type="button"
              onClick={() => onGoHome(requestedSlug)}
              className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[40px]"
            >
              Solicitar este subdominio
            </button>
          </div>

          {!APP_CONFIG.isProduction && tenants.length > 0 && (
            <div className="pt-5 border-t border-[#DFE1E6] dark:border-[#38414A] space-y-2.5">
              <p className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Consultoras de prueba disponibles ({APP_CONFIG.envLabel})
              </p>
              <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
                {tenants.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTenant(t.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F4F5F7]/70 dark:hover:bg-[#2C333A]/50 px-2 -mx-2 rounded-md transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF] truncate">
                        {t.name}
                      </div>
                      <div className="flex items-center gap-1 font-mono text-[11px] text-[#0052CC] dark:text-[#579DFF] truncate">
                        <Globe className="h-3 w-3 shrink-0" />
                        <span>{tenantSubdomainUrl(t.slug)}</span>
                      </div>
                    </div>
                    <span className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] shrink-0">
                      Abrir
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
