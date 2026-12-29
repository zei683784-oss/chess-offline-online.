import { dictionaries } from '../src/i18n/translations.js';

const langs = Object.keys(dictionaries);
if (!langs.includes('en') || !langs.includes('ar')) {
  console.error('Error: Both "en" and "ar" dictionaries are required.');
  process.exit(1);
}

const enKeys = new Set(Object.keys(dictionaries.en));
const arKeys = new Set(Object.keys(dictionaries.ar));
const allKeys = new Set([...enKeys, ...arKeys]);

const errors = [];

for (const key of allKeys) {
  if (!enKeys.has(key)) {
    errors.push(`Missing in EN: "${key}"`);
  } else if (typeof dictionaries.en[key] !== 'string' || dictionaries.en[key].trim() === '') {
    errors.push(`Empty or non-string value in EN: "${key}"`);
  }

  if (!arKeys.has(key)) {
    errors.push(`Missing in AR: "${key}"`);
  } else if (typeof dictionaries.ar[key] !== 'string' || dictionaries.ar[key].trim() === '') {
    errors.push(`Empty or non-string value in AR: "${key}"`);
  }
}

if (errors.length > 0) {
  console.error(`i18n check failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`i18n check passed: ${allKeys.size} keys verified in EN and AR.`);
