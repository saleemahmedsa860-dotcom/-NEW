import React, { useState } from 'react';
import { BookMarked, BookOpen, Heart, HeartHandshake, Mic, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { toArabicDigits } from '../lib/prayerEngine';
import { BottomSheet } from './BottomSheet';
import type { UserFavorite } from '../types/islamic';

interface FavoritesSheetProps {
  open: boolean;
  onClose: () => void;
}

const ITEM_TYPE_LABELS: Record<UserFavorite['itemType'], string> = {
  reciter: 'قارئ مفضّل',
  dhikr: 'ذكر محفوظ',
  dua: 'دعاء محفوظ',
  ayah: 'آية محفوظة',
};

export const FavoritesSheet: React.FC<FavoritesSheetProps> = ({ open, onClose }) => {
  const {
    bookmarks,
    favorites,
    openQuranAt,
    removeBookmark,
    toggleFavorite,
    setSelectedReciterById,
    setActiveSection,
  } = useApp();

  const [tab, setTab] = useState<'bookmarks' | 'favorites'>('bookmarks');

  const handleOpenFavorite = (fav: UserFavorite) => {
    if (fav.itemType === 'reciter') {
      setSelectedReciterById(fav.refId);
      setActiveSection('reciters');
    } else if (fav.itemType === 'dhikr' || fav.itemType === 'dua') {
      setActiveSection('adhkar');
    } else if (fav.itemType === 'ayah') {
      const [s, a] = fav.refId.split(':').map(Number);
      if (s > 0) {
        openQuranAt(s, a > 0 ? a : 1);
      } else {
        setActiveSection('quran');
      }
    }
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="مفضلاتي وعلاماتي"
      subtitle={`${toArabicDigits(bookmarks.length)} علامة قرآنية · ${toArabicDigits(favorites.length)} عنصر مفضّل`}
      backLayerId="favorites-sheet"
      headerExtra={
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-stone-100 dark:bg-[#07110E] p-1 border border-stone-200/80 dark:border-emerald-900/50">
          <button
            type="button"
            onClick={() => setTab('bookmarks')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'bookmarks'
                ? 'bg-emerald-900 text-amber-200 shadow-xs'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5 shrink-0" />
            <span>الآيات المحفوظة ({toArabicDigits(bookmarks.length)})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('favorites')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'favorites'
                ? 'bg-emerald-900 text-amber-200 shadow-xs'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            <Heart className="w-3.5 h-3.5 shrink-0" />
            <span>المفضلة ({toArabicDigits(favorites.length)})</span>
          </button>
        </div>
      }
    >
      <div className="p-4 sm:p-5 space-y-3">
        {tab === 'bookmarks' ? (
          bookmarks.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center text-emerald-700 dark:text-amber-300">
                <BookMarked className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-stone-800 dark:text-stone-100">
                  لا توجد علامات مرجعية محفوظة بعد
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  اضغط على أي آية في المصحف واختر «حفظ العلامة» للرجوع إليها سريعاً.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveSection('quran');
                  onClose();
                }}
                className="btn-primary text-xs px-4 py-2"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>الذهاب إلى المصحف</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="rounded-2xl border border-stone-200/90 dark:border-emerald-900/50 bg-white dark:bg-[#07110E] p-3.5 flex items-start justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      openQuranAt(bm.surahNumber, bm.ayahNumber);
                      onClose();
                    }}
                    className="flex-1 min-w-0 text-right space-y-1 cursor-pointer"
                  >
                    <p className="text-xs font-bold text-emerald-900 dark:text-amber-300">
                      {bm.surahName} · آية {toArabicDigits(bm.ayahNumber)}
                    </p>
                    <p className="font-quran text-base leading-relaxed text-stone-800 dark:text-stone-100 line-clamp-2">
                      {bm.ayahText}
                    </p>
                    {bm.note && (
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-1">
                        ملاحظة: {bm.note}
                      </p>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeBookmark(bm.id)}
                    aria-label="حذف العلامة"
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : favorites.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center text-emerald-700 dark:text-amber-300">
              <Heart className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-stone-800 dark:text-stone-100">
                قائمة المفضلة فارغة حالياً
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                يمكنك حفظ القراء المفضلين أو الأذكار للوصول السريع من هنا.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setActiveSection('reciters');
                  onClose();
                }}
                className="btn-secondary text-xs px-3.5 py-2"
              >
                <Mic className="w-3.5 h-3.5 shrink-0" />
                <span>القراء</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveSection('adhkar');
                  onClose();
                }}
                className="btn-secondary text-xs px-3.5 py-2"
              >
                <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                <span>الأذكار</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {favorites.map((fav) => (
              <div
                key={fav.id}
                className="rounded-2xl border border-stone-200/90 dark:border-emerald-900/50 bg-white dark:bg-[#07110E] p-3.5 flex items-center justify-between gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => handleOpenFavorite(fav)}
                  className="flex-1 min-w-0 text-right space-y-0.5 cursor-pointer"
                >
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-amber-300">
                    {ITEM_TYPE_LABELS[fav.itemType]}
                  </p>
                  <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                    {fav.title}
                  </p>
                  {fav.subtitle && (
                    <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                      {fav.subtitle}
                    </p>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void toggleFavorite({
                      itemType: fav.itemType,
                      refId: fav.refId,
                      title: fav.title,
                      subtitle: fav.subtitle,
                    })
                  }
                  aria-label="إزالة من المفضلة"
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 cursor-pointer"
                >
                  <Heart className="w-4 h-4 fill-current" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
