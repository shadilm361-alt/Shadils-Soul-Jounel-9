import type { JournalEntry, UserProfile } from './types';

const STORAGE_KEY = 'soul_journal_entries';
const USER_KEY = 'soul_journal_user';

export const getEntries = (): JournalEntry[] => {
  if (typeof window === 'undefined') return [];
  try {
    const data = window.localStorage.getItem(STORAGE_KEY);
    if (!data) return [];
    return JSON.parse(data);
  } catch (err) {
    console.error('Failed to get entries from local storage:', err);
    return [];
  }
};

export const saveEntries = (entries: JournalEntry[]): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    console.error('Failed to save entries to local storage:', err);
  }
};

export const addEntry = (entry: JournalEntry): JournalEntry[] => {
  const entries = getEntries();
  const updated = [entry, ...entries]; // push to front so newest is first
  saveEntries(updated);
  return updated;
};

export const deleteEntry = (id: string): JournalEntry[] => {
  const entries = getEntries();
  const updated = entries.filter(e => e.id !== id);
  saveEntries(updated);
  return updated;
};

export const updateEntry = (updatedEntry: JournalEntry): JournalEntry[] => {
  const entries = getEntries();
  const updated = entries.map(e => e.id === updatedEntry.id ? updatedEntry : e);
  saveEntries(updated);
  return updated;
};

export const getUser = (): UserProfile | null => {
  if (typeof window === 'undefined') return null;
  try {
    const data = window.localStorage.getItem(USER_KEY);
    if (!data) return null;
    return JSON.parse(data);
  } catch (err) {
    console.error('Failed to get user from local storage:', err);
    return null;
  }
};

export const saveUser = (user: UserProfile): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (err) {
    console.error('Failed to save user to local storage:', err);
  }
};

export const logoutUser = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(USER_KEY);
  } catch (err) {
    console.error('Failed to remove user from local storage:', err);
  }
};
