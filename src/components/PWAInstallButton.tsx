import React, { useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallAppModal } from './InstallAppModal';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled } = usePWAInstall();
  const [openModal, setOpenModal] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenModal(true)}
        aria-label={isInstalled ? 'حالة تثبيت التطبيق' : 'تثبيت التطبيق على الهاتف'}
        className={
          compact
            ? isInstallable && !isInstalled
              ? 'inline-flex items-center justify-center gap-1.5 rounded-xl h-10 w-10 sm:w-auto sm:px-3 text-xs font-bold text-[#05291E] bg-gradient-to-b from-[#EBD082] to-[#C89E3B] shadow-xs whitespace-nowrap shrink-0 cursor-pointer'
              : 'inline-flex items-center justify-center gap-1.5 rounded-xl h-10 w-10 sm:w-auto sm:px-3 text-xs font-medium border border-stone-200/80 dark:border-emerald-800/70 bg-stone-50 dark:bg-[#0F211B] text-stone-800 dark:text-stone-100 whitespace-nowrap shrink-0 cursor-pointer'
            : isInstalled
              ? 'btn-secondary px-3.5 py-2 text-xs whitespace-nowrap shrink-0'
              : isInstallable
                ? 'btn-gold px-4 py-2 text-xs sm:text-sm whitespace-nowrap shrink-0'
                : 'btn-secondary px-3.5 py-2 text-xs whitespace-nowrap shrink-0'
        }
      >
        {isInstalled ? (
          <>
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
            <span className={compact ? 'hidden sm:inline' : ''}>مثبّت على الهاتف</span>
          </>
        ) : (
          <>
            <Download className="w-4 h-4 shrink-0" />
            <span className={compact ? 'hidden sm:inline' : ''}>
              {isInstallable ? 'تثبيت التطبيق' : 'تثبيت على الهاتف'}
            </span>
          </>
        )}
      </button>

      <InstallAppModal open={openModal} onClose={() => setOpenModal(false)} />
    </>
  );
};
