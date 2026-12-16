/** Public URL of this deployment, without a trailing slash. */
export const SITE_URL = (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, '');

/** Default sender address of Firebase Authentication e-mails for this project. */
export const AUTH_EMAIL_SENDER = `noreply@${import.meta.env.VITE_FIREBASE_AUTH_DOMAIN}`;
