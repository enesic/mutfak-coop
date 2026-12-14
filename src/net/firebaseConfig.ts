/// <reference types="vite/client" />
import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { getDatabase, type Database } from 'firebase/database';

function readEnv(key: string): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const raw = env?.[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function getFirebaseConfig(): FirebaseOptions {
  return {
    apiKey: readEnv('VITE_FIREBASE_API_KEY'),
    authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN'),
    databaseURL: readEnv('VITE_FIREBASE_DATABASE_URL'),
    projectId: readEnv('VITE_FIREBASE_PROJECT_ID'),
    appId: readEnv('VITE_FIREBASE_APP_ID'),
  };
}

/**
 * Firebase Realtime Database yapılandırmasının geçerli olup olmadığını döner.
 * En azından VITE_FIREBASE_API_KEY ve VITE_FIREBASE_DATABASE_URL dolu olmalıdır.
 */
export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.databaseURL);
}

let cachedDatabase: Database | null = null;

/**
 * Lazy olarak Firebase uygulamasını başlatır ve Realtime Database örneğini döner.
 * Yapılandırılmadıysa `null` döner (oyun otomatik yerel BroadcastChannel moduna geçer).
 */
export function getFirebaseDatabase(): Database | null {
  if (!isFirebaseConfigured()) return null;
  if (cachedDatabase) return cachedDatabase;
  try {
    const config = getFirebaseConfig();
    const app = getApps().length > 0 ? getApp() : initializeApp(config);
    cachedDatabase = getDatabase(app);
    return cachedDatabase;
  } catch {
    return null;
  }
}
