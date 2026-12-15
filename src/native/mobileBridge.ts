import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import type { SfxType } from '../types/game';

const isNativeAndroid = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

let lastHapticAt = 0;

/**
 * Configures native Android fullscreen + landscape orientation lock.
 * Safe no-op in desktop/mobile web browsers.
 */
export async function initMobileBridge(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await ScreenOrientation.lock({ orientation: 'landscape' });
  } catch {
    // Fallback handled natively by AndroidManifest sensorLandscape
  }

  try {
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.hide();
  } catch {
    // StatusBar plugin optional on web
  }

  if (isNativeAndroid()) {
    document.documentElement.classList.add('platform-android');
  }
}

/**
 * Maps game SFX events to subtle native haptic pulses on Android.
 */
export function triggerHaptic(sfx: SfxType): void {
  if (!Capacitor.isNativePlatform()) return;

  const now = performance.now();
  if (now - lastHapticAt < 45) return;
  lastHapticAt = now;

  switch (sfx) {
    case 'pickup':
    case 'drop':
    case 'dash':
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
      break;
    case 'chop':
    case 'cook_done':
    case 'wash_done':
      void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => undefined);
      break;
    case 'serve_ok':
    case 'shift_end':
      void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
      break;
    case 'burn_warn':
      void Haptics.notification({ type: NotificationType.Warning }).catch(() => undefined);
      break;
    case 'burn':
    case 'serve_wrong':
    case 'order_expired':
      void Haptics.notification({ type: NotificationType.Error }).catch(() => undefined);
      break;
  }
}
