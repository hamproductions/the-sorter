import { createDirect } from '~/lib/personal-sync/direct';
import {
  CURRENT_SESSION_PREFIXES,
  CURRENT_SESSIONS_MIGRATED_KEY,
  SAVED_STATES_KEY
} from '~/utils/save-state';
import { appStorage, usesIndexedDB } from '~/utils/storage';
import { collections } from './collections';

export const ACCOUNT_URL = 'https://personal.ham-san.net/account/';

export const account = createDirect({
  app: 'the-sorter',
  publicUrl: 'https://hamproductions.github.io/the-sorter/',
  collections
});

/** A browser without any sort has nothing to convert. What arrives from the account was converted where it was made. */
const skipConversionWhenEmpty = () => {
  const isEmpty = [
    SAVED_STATES_KEY,
    ...CURRENT_SESSION_PREFIXES.map(({ prefix }) => `${prefix}sort-state`)
  ].every((key) => appStorage.getItem(key) === null);
  if (isEmpty) appStorage.setItem(CURRENT_SESSIONS_MIGRATED_KEY, 'true');
};

const open = async () => {
  // Without the database the app only sees half of its data, which would look like deletions.
  if (!usesIndexedDB()) return false;
  if (localStorage.getItem('personal-sync:the-sorter')) skipConversionWhenEmpty();
  return account.open();
};

let opening: Promise<boolean> | undefined;

/** Runs before the first page reads anything. Ends without an answer when the browser leaves to connect. */
export const openPersonal = async () => {
  opening ??= open().catch(() => false);
  if (await opening) await new Promise(() => {});
};
