import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, MapPin, AlertTriangle, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  computeDistanceToKaabaKm,
  computeQiblaBearing,
  toArabicDigits,
} from '../../lib/prayerEngine';
import { triggerHapticFeedback } from '../../lib/audioManager';
import { BottomSheet } from '../BottomSheet';

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  return ((toDeg - fromDeg + 540) % 360) - 180;
}

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  const legacyOrientation = (window as Window & { orientation?: number }).orientation;
  return typeof legacyOrientation === 'number' ? legacyOrientation : 0;
}

export const QiblaView: React.FC = () => {
  const { profile, syncLocationNow, locationSyncing } = useApp();
  const [displayHeading, setDisplayHeading] = useState<number>(0);
  const [sensorActive, setSensorActive] = useState<boolean>(false);
  const [needsIOSPermission, setNeedsIOSPermission] = useState<boolean>(false);
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [magneticInterference, setMagneticInterference] = useState<boolean>(false);
  const [showCalibration, setShowCalibration] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<string>('');

  const dialSvgRef = useRef<SVGSVGElement | null>(null);
  const hasAbsoluteRef = useRef<boolean>(false);
  const sensorActiveRef = useRef<boolean>(false);
  const initializedVecRef = useRef<boolean>(false);
  const smoothVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 1 });
  const targetHeadingRef = useRef<number>(0);
  const currentDialAngleRef = useRef<number>(0);
  const lastUiHeadingRef = useRef<number>(0);
  const lastUiTimeRef = useRef<number>(0);
  const wasAlignedRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  const qiblaBearing = useMemo(
    () => computeQiblaBearing(profile.latitude, profile.longitude),
    [profile.latitude, profile.longitude]
  );

  const distanceKm = useMemo(
    () => computeDistanceToKaabaKm(profile.latitude, profile.longitude),
    [profile.latitude, profile.longitude]
  );

  const applyDialAngle = useCallback((angleDeg: number) => {
    if (dialSvgRef.current) {
      dialSvgRef.current.style.transform = `translate3d(0, 0, 0) rotate(${angleDeg.toFixed(2)}deg)`;
    }
  }, []);

  const pushRawHeading = useCallback((rawDeg: number) => {
    const cleanDeg = normalizeDeg(rawDeg);
    const rad = (cleanDeg * Math.PI) / 180;
    const vx = Math.sin(rad);
    const vy = Math.cos(rad);

    if (!initializedVecRef.current) {
      initializedVecRef.current = true;
      smoothVecRef.current = { x: vx, y: vy };
      targetHeadingRef.current = cleanDeg;
      currentDialAngleRef.current = -cleanDeg;
      applyDialAngle(-cleanDeg);
      lastUiHeadingRef.current = Math.round(cleanDeg);
      setDisplayHeading(Math.round(cleanDeg));
      return;
    }

    // Circular low-pass exponential smoothing avoids 0/360 wrap jumps and magnetometer jitter
    const alpha = 0.14;
    const nx = smoothVecRef.current.x * (1 - alpha) + vx * alpha;
    const ny = smoothVecRef.current.y * (1 - alpha) + vy * alpha;
    const len = Math.hypot(nx, ny) || 1;
    smoothVecRef.current = { x: nx / len, y: ny / len };

    const smoothedDeg = normalizeDeg((Math.atan2(smoothVecRef.current.x, smoothVecRef.current.y) * 180) / Math.PI);
    // Deadband filter of 0.6 deg to prevent micro-tremors while still tracking motion smoothly
    if (Math.abs(shortestAngleDelta(targetHeadingRef.current, smoothedDeg)) >= 0.6) {
      targetHeadingRef.current = smoothedDeg;
    }
  }, [applyDialAngle]);

  useEffect(() => {
    const devOrientation = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (devOrientation && typeof devOrientation.requestPermission === 'function') {
      setNeedsIOSPermission(true);
    }

    const markSensorActive = () => {
      if (!sensorActiveRef.current) {
        sensorActiveRef.current = true;
        setSensorActive(true);
      }
    };

    const handleAbsoluteOrientation = (e: DeviceOrientationEvent) => {
      const ev = e as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
        webkitCompassAccuracy?: number;
      };
      if (typeof ev.webkitCompassHeading === 'number' && !Number.isNaN(ev.webkitCompassHeading)) {
        hasAbsoluteRef.current = true;
        markSensorActive();
        pushRawHeading(ev.webkitCompassHeading);
        setMagneticInterference(
          typeof ev.webkitCompassAccuracy === 'number' && ev.webkitCompassAccuracy > 25
        );
      } else if (typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) {
        hasAbsoluteRef.current = true;
        markSensorActive();
        const screenAngle = getScreenOrientationAngle();
        pushRawHeading(360 - e.alpha + screenAngle);
      }
    };

    const handleRelativeOrientation = (e: DeviceOrientationEvent) => {
      const ev = e as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
        webkitCompassAccuracy?: number;
      };
      if (typeof ev.webkitCompassHeading === 'number' && !Number.isNaN(ev.webkitCompassHeading)) {
        hasAbsoluteRef.current = true;
        markSensorActive();
        pushRawHeading(ev.webkitCompassHeading);
        setMagneticInterference(
          typeof ev.webkitCompassAccuracy === 'number' && ev.webkitCompassAccuracy > 25
        );
        return;
      }
      if (hasAbsoluteRef.current && e.absolute !== true) return;
      if (typeof e.alpha === 'number' && !Number.isNaN(e.alpha)) {
        if (e.absolute === true) {
          hasAbsoluteRef.current = true;
        }
        markSensorActive();
        const screenAngle = getScreenOrientationAngle();
        pushRawHeading(360 - e.alpha + screenAngle);
      }
    };

    window.addEventListener(
      'deviceorientationabsolute' as keyof WindowEventMap,
      handleAbsoluteOrientation as EventListener,
      true
    );
    window.addEventListener('deviceorientation', handleRelativeOrientation, true);

    // Smooth animation loop: interpolates unwrapped dial rotation without fighting CSS transitions
    // and throttles React state updates to ~10fps so UI text stays rock-steady
    const tick = (now: number) => {
      const desiredDialAngle = -targetHeadingRef.current;
      const currentDialWrapped = normalizeDeg(-currentDialAngleRef.current);
      const deltaHeading = shortestAngleDelta(currentDialWrapped, targetHeadingRef.current);

      if (Math.abs(deltaHeading) > 0.08) {
        currentDialAngleRef.current -= deltaHeading * 0.22;
        applyDialAngle(currentDialAngleRef.current);
      } else if (Math.abs(shortestAngleDelta(normalizeDeg(-currentDialAngleRef.current), targetHeadingRef.current)) > 0.01) {
        currentDialAngleRef.current = desiredDialAngle;
        applyDialAngle(currentDialAngleRef.current);
      }

      const roundedHeading = Math.round(targetHeadingRef.current) % 360;
      if (
        roundedHeading !== lastUiHeadingRef.current &&
        now - lastUiTimeRef.current >= 95
      ) {
        lastUiHeadingRef.current = roundedHeading;
        lastUiTimeRef.current = now;
        setDisplayHeading(roundedHeading);
      }

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener(
        'deviceorientationabsolute' as keyof WindowEventMap,
        handleAbsoluteOrientation as EventListener,
        true
      );
      window.removeEventListener('deviceorientation', handleRelativeOrientation, true);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [applyDialAngle, pushRawHeading]);

  const requestCompassPermission = async () => {
    triggerHapticFeedback(40, profile.vibrateEnabled !== false);
    const devOrientation = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (devOrientation && typeof devOrientation.requestPermission === 'function') {
      try {
        const result = await devOrientation.requestPermission();
        if (result === 'granted') {
          setNeedsIOSPermission(false);
          setPermissionDenied(false);
        } else {
          setPermissionDenied(true);
        }
      } catch {
        setPermissionDenied(true);
      }
    }
  };

  const refreshGPS = async () => {
    setGpsStatus('');
    const result = await syncLocationNow();
    if (result.error) {
      setGpsStatus(result.error);
    } else if (result.updated) {
      setGpsStatus(`تم تحديث الموقع إلى ${result.city || 'موقعك الحالي'}`);
    } else {
      setGpsStatus('موقعك محدّث بالفعل.');
    }
  };

  const handleManualHeadingChange = (value: number) => {
    const clean = normalizeDeg(value);
    const rad = (clean * Math.PI) / 180;
    initializedVecRef.current = true;
    smoothVecRef.current = { x: Math.sin(rad), y: Math.cos(rad) };
    targetHeadingRef.current = clean;
    const currentWrapped = normalizeDeg(-currentDialAngleRef.current);
    const delta = shortestAngleDelta(currentWrapped, clean);
    currentDialAngleRef.current -= delta;
    applyDialAngle(currentDialAngleRef.current);
    lastUiHeadingRef.current = Math.round(clean);
    setDisplayHeading(Math.round(clean));
  };

  const relativeAngle = normalizeDeg(qiblaBearing - displayHeading);
  const signedDelta = relativeAngle > 180 ? relativeAngle - 360 : relativeAngle;
  const isAligned = Math.abs(signedDelta) <= 4;

  useEffect(() => {
    if (isAligned && !wasAlignedRef.current && sensorActive) {
      triggerHapticFeedback(60, profile.vibrateEnabled !== false);
    }
    wasAlignedRef.current = isAligned;
  }, [isAligned, profile.vibrateEnabled, sensorActive]);

  const directionPrompt = isAligned
    ? 'أنت الآن متجه نحو القبلة المشرفة بدقة'
    : signedDelta > 0
      ? `أدر الهاتف بمقدار ${Math.round(Math.abs(signedDelta))}° نحو اليمين`
      : `أدر الهاتف بمقدار ${Math.round(Math.abs(signedDelta))}° نحو اليسار`;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Header Strip */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200 truncate">
            بوصلة القبلة
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums truncate">
            {profile.city} · {toArabicDigits(Math.round(qiblaBearing))}° · {toArabicDigits(Math.round(distanceKm))} كم
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={locationSyncing}
            onClick={refreshGPS}
            aria-label="تحديث الموقع GPS"
            title="تحديث الموقع"
            className="btn-primary h-11 px-3 text-xs whitespace-nowrap"
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <span>{locationSyncing ? 'تحديد...' : 'موقعي'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCalibration(true)}
            aria-label="معايرة البوصلة"
            title="معايرة البوصلة"
            className="btn-secondary w-11 h-11 p-0 rounded-xl"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {gpsStatus && (
        <p className="text-xs text-emerald-800 dark:text-amber-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-2">
          {gpsStatus}
        </p>
      )}

      {needsIOSPermission && (
        <button
          type="button"
          onClick={requestCompassPermission}
          className="btn-gold w-full min-h-[46px] py-3"
        >
          السماح بالوصول إلى مستشعر البوصلة في الهاتف
        </button>
      )}

      {permissionDenied && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 p-3.5 text-xs text-amber-900 dark:text-amber-200">
          تم رفض إذن مستشعر البوصلة. فعّل إذن الحركة والاتجاه من إعدادات المتصفح أو حرّك المؤشر يدوياً أدناه.
        </div>
      )}

      {magneticInterference && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 p-3.5 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>
            تم رصد تشويش مغناطيسي قريب. حرّك الهاتف على شكل رقم (٨) بعيداً عن المعادن.
          </span>
        </div>
      )}

      {/* Focal Astrolabe Qibla Compass */}
      <div
        className={`overflow-hidden rounded-2xl sm:rounded-3xl border text-white p-5 sm:p-8 flex flex-col items-center justify-center gap-5 sm:gap-6 transition-colors duration-300 ${
          isAligned
            ? 'border-amber-300/75 bg-gradient-to-b from-[#074A38] to-[#021C15] shadow-[0_0_40px_-10px_rgba(245,208,107,0.35)]'
            : 'border-stone-200 dark:border-emerald-900/50 bg-gradient-to-b from-[#063E2F] to-[#021C15]'
        }`}
        style={{ contain: 'layout style paint' }}
      >
        <div
          className={`min-h-[32px] px-3.5 py-1.5 rounded-full flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-center tabular-nums transition-colors ${
            isAligned ? 'bg-amber-300/20 text-amber-200 border border-amber-300/40' : 'text-emerald-100/90'
          }`}
        >
          {isAligned ? <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" /> : <Compass className="w-4 h-4 shrink-0" />}
          <span>{directionPrompt}</span>
        </div>

        {/* Fixed Top Phone-Heading Marker */}
        <div className="relative w-64 h-64 sm:w-80 sm:h-80 flex items-center justify-center select-none">
          <div
            aria-hidden="true"
            className={`absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-x-[7px] border-x-transparent border-t-[11px] ${
              isAligned ? 'border-t-amber-300' : 'border-t-emerald-200/80'
            }`}
          />

          {/* Outer Gold Bezel */}
          <div
            className={`absolute inset-0 rounded-full border-4 transition-colors duration-200 shadow-2xl ${
              isAligned
                ? 'border-amber-300 shadow-amber-400/30'
                : 'border-amber-500/50 shadow-black/50'
            }`}
          />

          {/* GPU-Accelerated Rotating Compass Dial */}
          <svg
            ref={dialSvgRef}
            viewBox="0 0 300 300"
            className="w-full h-full will-change-transform"
            style={{ transform: 'translate3d(0, 0, 0) rotate(0deg)' }}
          >
            <circle cx="150" cy="150" r="136" fill="#04291F" stroke="#D4AF37" strokeWidth="2" />
            <circle cx="150" cy="150" r="105" fill="none" stroke="#D4AF37" strokeOpacity="0.3" strokeDasharray="4 4" />
            <text x="150" y="34" textAnchor="middle" fill="#F5D782" fontSize="16" fontWeight="bold">ش</text>
            <text x="266" y="155" textAnchor="middle" fill="#CBD5E1" fontSize="14">شر</text>
            <text x="150" y="276" textAnchor="middle" fill="#CBD5E1" fontSize="14">ج</text>
            <text x="34" y="155" textAnchor="middle" fill="#CBD5E1" fontSize="14">غ</text>

            <g transform={`rotate(${qiblaBearing} 150 150)`}>
              <polygon points="150,24 162,150 150,136 138,150" fill="#F5D782" />
              <rect x="142" y="14" width="16" height="16" rx="2" fill="#111827" stroke="#F5D782" strokeWidth="2" />
            </g>
          </svg>

          <div className="absolute w-6 h-6 rounded-full bg-amber-300 border-4 border-emerald-950 shadow-md z-10" />
        </div>

        {/* Sensor Readout & Manual Slider Fallback */}
        <div className="w-full max-w-sm space-y-2 text-center">
          <p className="text-xs text-emerald-200/85 tabular-nums min-h-[20px]">
            {sensorActive
              ? `اتجاه الهاتف الحالي: ${toArabicDigits(displayHeading)}°`
              : 'اسحب للمعاينة اليدوية للاتجاه:'}
          </p>
          <input
            type="range"
            min={0}
            max={359}
            value={displayHeading}
            onChange={(e) => handleManualHeadingChange(Number(e.target.value))}
            aria-label="تدوير اتجاه البوصلة يدوياً"
            className="w-full accent-amber-400 cursor-pointer"
          />
        </div>
      </div>

      {/* Calibration Bottom Sheet */}
      <BottomSheet
        open={showCalibration}
        onClose={() => setShowCalibration(false)}
        title="معايرة البوصلة بدقة"
        backLayerId="qibla-calibration"
      >
        <div className="p-4 sm:p-5 space-y-3 text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
          <ol className="list-decimal list-inside space-y-2">
            <li>ابتعد عن الأجسام المعدنية والأغطية المغناطيسية للهاتف.</li>
            <li>أمسك الهاتف وحرّكه في الهواء على شكل رقم ثمانية (∞) ثلاث مرات متتالية.</li>
            <li>تأكد من تفعيل خدمة الموقع (GPS) للحصول على إحداثياتك الدقيقة.</li>
          </ol>
        </div>
      </BottomSheet>
    </div>
  );
};
