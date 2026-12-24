import React from 'react';
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
  type PanInfo,
} from 'motion/react';
import { X } from 'lucide-react';
import { useHardwareBackLayer } from '../lib/backNavigation';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  headerExtra?: React.ReactNode;
  maxWidthClass?: string;
  backLayerId: string;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  maxWidthClass = 'sm:max-w-xl',
  backLayerId,
  children,
}) => {
  const dragControls = useDragControls();
  const shouldReduceMotion = useReducedMotion();

  useHardwareBackLayer(open, onClose, backLayerId);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 85 || info.velocity.y > 420) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: shouldReduceMotion ? 0.05 : 0.18 }}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { y: '100%', opacity: 0.9 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { y: '100%', opacity: 0.85 }}
            transition={{ duration: shouldReduceMotion ? 0.05 : 0.24, ease: [0.16, 1, 0.3, 1] }}
            drag={shouldReduceMotion ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.48 }}
            onDragEnd={handleDragEnd}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-[#FCFBF7] dark:bg-[#0B1914] border-t sm:border border-stone-200/90 dark:border-emerald-800/60 shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]`}
          >
            {/* Swipe Handle + Draggable Sheet Header */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="touch-none select-none cursor-grab active:cursor-grabbing"
            >
              <div className="pt-2.5 pb-1 flex justify-center sm:hidden">
                <span className="w-11 h-1.5 rounded-full bg-stone-300 dark:bg-emerald-800" />
              </div>

              {(title || headerExtra) && (
                <div className="px-4 sm:px-5 pt-2.5 pb-3 border-b border-stone-200/80 dark:border-emerald-900/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      {title && (
                        <h3 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200 truncate">
                          {title}
                        </h3>
                      )}
                      {subtitle && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                          {subtitle}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="إغلاق"
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-emerald-900/40 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {headerExtra}
                </div>
              )}
            </div>

            {/* Scrollable Body (does not trigger sheet drag) */}
            <div className="flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
