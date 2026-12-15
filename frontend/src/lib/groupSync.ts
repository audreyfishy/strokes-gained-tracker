/**
 * Utility for synchronizing the the Main Group selection across components.
 */

const MAIN_GROUP_STORAGE_KEY = 'sgTracker.activeGroupId'; // Reuse existing key for compatibility
const MAIN_GROUP_CHANGE_EVENT = 'sgTracker.mainGroupChanged';

/**
 * Sets the main group ID and notifies other components.
 */
export const setMainGroupId = (groupId: string | null) => {
  if (typeof window === 'undefined') return;

  if (groupId) {
    localStorage.setItem(MAIN_GROUP_STORAGE_KEY, groupId);
  } else {
    localStorage.removeItem(MAIN_GROUP_STORAGE_KEY);
  }

  // Dispatch custom event for real-time synchronization
  window.dispatchEvent(new CustomEvent(MAIN_GROUP_CHANGE_EVENT, { detail: { groupId } }));
};

/**
 * Gets the current main group ID from localStorage.
 */
export const getMainGroupId = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(MAIN_GROUP_STORAGE_KEY);
};

/**
 * Subscribes to main group change events.
 * Returns an unsubscribe function.
 */
export const subscribeToMainGroupChange = (callback: (groupId: string | null) => void) => {
  if (typeof window === 'undefined') return () => { };

  const handler = (event: any) => {
    callback(event.detail?.groupId ?? null);
  };

  window.addEventListener(MAIN_GROUP_CHANGE_EVENT, handler);
  return () => window.removeEventListener(MAIN_GROUP_CHANGE_EVENT, handler);
};
