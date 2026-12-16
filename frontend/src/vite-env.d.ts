/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string
  readonly VITE_FIREBASE_API_KEY: string
  readonly VITE_FIREBASE_AUTH_DOMAIN: string
  readonly VITE_FIREBASE_PROJECT_ID: string
  readonly VITE_FIREBASE_STORAGE_BUCKET: string
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID: string
  readonly VITE_FIREBASE_APP_ID: string
  /** App-wide admin email (optional) */
  readonly VITE_ADMIN_EMAIL?: string
  /** Group whose members see the practice journal feature (optional) */
  readonly VITE_JOURNAL_GROUP_NAME?: string
  /** Public URL of this deployment, used for canonical / OGP links (optional) */
  readonly VITE_SITE_URL?: string
  /** GA4 measurement ID. Analytics is off when empty (optional) */
  readonly VITE_GA_MEASUREMENT_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
