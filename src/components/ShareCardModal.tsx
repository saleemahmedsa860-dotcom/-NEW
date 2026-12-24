import React, { useEffect, useState } from 'react';
import { Download, Image as ImageIcon, Share2, X } from 'lucide-react';
import { useHardwareBackLayer } from '../lib/backNavigation';

export interface ShareCardPayload {
  kind: 'ayah' | 'dua' | 'dhikr';
  badge: string;
  mainText: string;
  sourceLabel: string;
  subtitle?: string;
}

type CardThemeId = 'emerald' | 'parchment' | 'night';
type CardAspectId = 'portrait' | 'story';

interface ShareCardModalProps {
  payload: ShareCardPayload | null;
  onClose: () => void;
}

const CARD_THEMES: Array<{
  id: CardThemeId;
  label: string;
  bgTop: string;
  bgBottom: string;
  border: string;
  accent: string;
  text: string;
  muted: string;
}> = [
  {
    id: 'emerald',
    label: 'زمردي رمضاني',
    bgTop: '#042A20',
    bgBottom: '#02150F',
    border: '#D4AF37',
    accent: '#F5D06B',
    text: '#FFFDF7',
    muted: '#A7F3D0',
  },
  {
    id: 'parchment',
    label: 'رقعة ذهبية',
    bgTop: '#FCF8EC',
    bgBottom: '#F1E7CB',
    border: '#B88924',
    accent: '#8E6414',
    text: '#102A22',
    muted: '#3F5C52',
  },
  {
    id: 'night',
    label: 'ليل السحر',
    bgTop: '#101D33',
    bgBottom: '#070E1A',
    border: '#E5B94C',
    accent: '#FDE68A',
    text: '#F8FAFC',
    muted: '#CBD5E1',
  },
];

function wrapArabicLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderCardDataUrl(
  payload: ShareCardPayload,
  themeId: CardThemeId,
  aspectId: CardAspectId
): Promise<string> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const theme = CARD_THEMES.find((t) => t.id === themeId) ?? CARD_THEMES[0];
  const width = 1080;
  const height = aspectId === 'story' ? 1920 : 1350;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle top ambient lantern glow
  const glow = ctx.createRadialGradient(width / 2, height * 0.16, 20, width / 2, height * 0.16, 460);
  glow.addColorStop(0, themeId === 'parchment' ? 'rgba(212,175,55,0.16)' : 'rgba(245,208,107,0.18)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Double Islamic ornamental border
  ctx.strokeStyle = theme.border;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, width - 96, height - 96);
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(66, 66, width - 132, height - 132);
  ctx.globalAlpha = 1;

  // Decorative corner crescents/diamonds
  const corners = [
    [66, 66],
    [width - 66, 66],
    [66, height - 66],
    [width - 66, height - 66],
  ];
  ctx.fillStyle = theme.border;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx + 10, cy);
    ctx.lineTo(cx, cy + 10);
    ctx.lineTo(cx - 10, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Top Crescent Motif
  const crestY = aspectId === 'story' ? 195 : 155;
  ctx.save();
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(width / 2, crestY, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.bgTop;
  ctx.beginPath();
  ctx.arc(width / 2 - 11, crestY - 4, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Badge label
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.accent;
  ctx.font = 'bold 34px "Noto Naskh Arabic", "Amiri", serif';
  ctx.fillText(payload.badge, width / 2, crestY + 86);

  // Auto-fit main calligraphy text
  const contentWidth = width - 210;
  const maxContentHeight = aspectId === 'story' ? 1050 : 650;
  const formattedText =
    payload.kind === 'ayah' ? `﴿ ${payload.mainText} ﴾` : `« ${payload.mainText} »`;

  let fontSize = 58;
  let lines: string[] = [];
  let lineHeight = 98;

  while (fontSize >= 32) {
    ctx.font = `${fontSize}px "Amiri Quran", "Amiri", "Noto Naskh Arabic", serif`;
    lines = wrapArabicLines(ctx, formattedText, contentWidth);
    lineHeight = Math.round(fontSize * 1.78);
    if (lines.length * lineHeight <= maxContentHeight) {
      break;
    }
    fontSize -= 3;
  }

  const blockHeight = lines.length * lineHeight;
  const centerY = height * 0.51;
  let cursorY = centerY - blockHeight / 2 + lineHeight * 0.65;

  ctx.fillStyle = theme.text;
  ctx.font = `${fontSize}px "Amiri Quran", "Amiri", "Noto Naskh Arabic", serif`;
  for (const line of lines) {
    ctx.fillText(line, width / 2, cursorY);
    cursorY += lineHeight;
  }

  // Ornamental Divider
  const divY = Math.min(height - 250, cursorY + 34);
  ctx.strokeStyle = theme.border;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 140, divY);
  ctx.lineTo(width / 2 + 140, divY);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Source / Citation
  ctx.fillStyle = theme.accent;
  ctx.font = 'bold 30px "Noto Naskh Arabic", "Amiri", serif';
  ctx.fillText(payload.sourceLabel, width / 2, divY + 56);

  if (payload.subtitle) {
    ctx.fillStyle = theme.muted;
    ctx.font = '25px "Noto Naskh Arabic", "Amiri", sans-serif';
    ctx.fillText(payload.subtitle, width / 2, divY + 102);
  }

  // Bottom App Signature
  ctx.fillStyle = theme.muted;
  ctx.globalAlpha = 0.85;
  ctx.font = 'bold 26px "Noto Naskh Arabic", sans-serif';
  ctx.fillText('تطبيق السكينة · رفيقك الإيماني', width / 2, height - 102);
  ctx.globalAlpha = 1;

  return canvas.toDataURL('image/png');
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({ payload, onClose }) => {
  const [themeId, setThemeId] = useState<CardThemeId>('emerald');
  const [aspectId, setAspectId] = useState<CardAspectId>('portrait');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('');

  useHardwareBackLayer(Boolean(payload), onClose, 'share-card-modal');

  useEffect(() => {
    if (!payload) return;
    let active = true;
    setStatusMsg('');
    void renderCardDataUrl(payload, themeId, aspectId).then((url) => {
      if (active) setPreviewUrl(url);
    });
    return () => {
      active = false;
    };
  }, [payload, themeId, aspectId]);

  if (!payload) return null;

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `sakina-${payload.kind}-card.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setStatusMsg('تم حفظ البطاقة على جهازك ✓');
  };

  const handleShareImage = async () => {
    if (!previewUrl) return;
    try {
      const res = await fetch(previewUrl);
      const blob = await res.blob();
      const file = new File([blob], `sakina-${payload.kind}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({
          files: [file],
          title: payload.badge,
          text: `${payload.badge} — ${payload.sourceLabel}`,
        });
        setStatusMsg('تمت مشاركة البطاقة ✓');
        return;
      }
    } catch {
      // Fallback to PNG download
    }
    handleDownload();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border border-stone-200 dark:border-emerald-800/70 bg-white dark:bg-[#0B1914] shadow-2xl p-4 sm:p-5 space-y-4 max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-emerald-950 dark:text-amber-200">
            <ImageIcon className="w-5 h-5 text-amber-600 dark:text-amber-300 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold">مشاركة كبطاقة مصوّرة</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-10 h-10 rounded-xl border border-stone-200 dark:border-emerald-800 flex items-center justify-center text-stone-600 dark:text-stone-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Theme & Aspect Switchers */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {CARD_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemeId(t.id)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  themeId === t.id
                    ? 'border-amber-500 bg-emerald-900 text-amber-200 dark:bg-amber-400 dark:text-[#05291E]'
                    : 'border-stone-200 dark:border-emerald-900/60 bg-stone-50 dark:bg-[#07130F] text-stone-700 dark:text-stone-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAspectId('portrait')}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                aspectId === 'portrait'
                  ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-900/40 text-emerald-900 dark:text-amber-200'
                  : 'border-stone-200 dark:border-emerald-900/60 text-stone-600 dark:text-stone-300'
              }`}
            >
              بطاقة (٤:٥)
            </button>
            <button
              type="button"
              onClick={() => setAspectId('story')}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                aspectId === 'story'
                  ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-900/40 text-emerald-900 dark:text-amber-200'
                  : 'border-stone-200 dark:border-emerald-900/60 text-stone-600 dark:text-stone-300'
              }`}
            >
              ستوري (٩:١٦)
            </button>
          </div>
        </div>

        {/* Live Rendered Preview */}
        <div className="rounded-2xl bg-stone-100 dark:bg-[#050E0B] border border-stone-200/80 dark:border-emerald-900/50 p-3 flex items-center justify-center min-h-[260px]">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={payload.badge}
              className="max-h-[46dvh] w-auto rounded-xl shadow-lg object-contain"
            />
          ) : (
            <p className="text-xs text-stone-500">جاري تصميم البطاقة...</p>
          )}
        </div>

        {statusMsg && (
          <p className="text-center text-xs font-semibold text-emerald-800 dark:text-amber-300">
            {statusMsg}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            className="btn-secondary min-h-[44px] py-2.5 text-xs sm:text-sm"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>حفظ الصورة</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShareImage()}
            className="btn-gold min-h-[44px] py-2.5 text-xs sm:text-sm"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>مشاركة البطاقة</span>
          </button>
        </div>
      </div>
    </div>
  );
};
