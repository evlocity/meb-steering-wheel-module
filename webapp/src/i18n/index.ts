import { en, type Messages } from './en';

// To add a language: copy en.ts to e.g. nl.ts as `export const nl: Messages = {…}` and list it here.
const catalogs: Record<string, Messages> = { en };

const lang = typeof navigator === 'undefined' ? 'en' : navigator.language.split('-')[0];

export const t: Messages = catalogs[lang] ?? en;
export type { Messages };
