// Firebase client configuration and helper functions (redirect flow)
// Copy values from your Firebase project settings into Vite env variables (VITE_...)
import { initializeApp, FirebaseApp } from 'firebase/app'
import type { Auth } from 'firebase/auth'
import { getAuth } from 'firebase/auth'

// Read Vite envs (these are undefined in some CI/dev setups until you add them)
const apiKey = import.meta.env.VITE_FIREBASE_API_KEY || ''
const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || ''
const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || ''
const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || ''
const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || ''
const appId = import.meta.env.VITE_FIREBASE_APP_ID || ''

// Development environment configuration
const firestoreEnv = import.meta.env.VITE_FIRESTORE_ENV || 'prod'

export const firebaseConfig = {
  apiKey,
  authDomain,
  projectId,
  storageBucket,
  messagingSenderId,
  appId,
}

let app: FirebaseApp | null = null
let auth: Auth | null = null

// Only initialize Firebase Auth when a minimal config (apiKey + projectId) is present.
// For safety: when running the Vite dev server we avoid initializing the Firebase
// client if the configured projectId looks like the production project (to prevent
// accidental reads/writes in production from a developer machine). To override,
// set VITE_FORCE_FIREBASE_INIT=true in your dev env.
const hasMinimalConfig = Boolean(apiKey && projectId)
const isDev = Boolean(import.meta.env.DEV)
const forceInit = Boolean(import.meta.env.VITE_FORCE_FIREBASE_INIT)
const looksLikeProd = projectId && projectId.toString().includes('prod')
const shouldSkipFirebaseInitInDev = isDev && looksLikeProd && !forceInit

if (hasMinimalConfig && !shouldSkipFirebaseInitInDev) {
  try {
    app = initializeApp(firebaseConfig)
    try {
      auth = getAuth(app)
    } catch (e) {
      // getAuth can still throw for misconfigured environments; keep app alive.
      // eslint-disable-next-line no-console
      console.warn('Firebase getAuth() failed:', e)
      auth = null
    }
  } catch (e) {
    // initializeApp failed (very rare) — log and continue without auth.
    // eslint-disable-next-line no-console
    console.warn('Firebase initializeApp failed:', e)
    app = null
    auth = null
  }
} else {
  // Helpful message for developers running the frontend without env vars set
  // or when we intentionally skip initializing Firebase in dev to avoid hitting prod.
  // eslint-disable-next-line no-console
  if (shouldSkipFirebaseInitInDev) {
    console.warn(
      'Detected production Firebase projectId while running Vite in DEV. Skipping Firebase client initialization to avoid contacting production.\n' +
        'If you really want to initialize the client in dev, set VITE_FORCE_FIREBASE_INIT=true in your .env or shell.'
    )
  } else {
    console.warn(
      'VITE_FIREBASE_* env vars missing (e.g. VITE_FIREBASE_API_KEY). Firebase not initialized.\n' +
        'Set the Vite env variables or use the Firebase emulator for local development.'
    )
  }
}

// Firestore collection name helper for environment prefixing
export function getCollectionName(baseName: string): string {
  if (!firestoreEnv || firestoreEnv === 'prod') {
    return baseName
  }
  
  // Clean environment name and add prefix
  const envClean = firestoreEnv.trim().replace(/^_+|_+$/g, '')
  return `${envClean}_${baseName}`
}

// Export environment info for debugging
export const firestoreEnvironment = firestoreEnv

export { app, auth }
export default app
