import { readFileSync } from 'node:fs';

const cache = new Map();

/**
 * Load and cache a static CSS/JS panel template from `runtime/templates/`.
 * @param {string} name
 * @returns {string}
 */
export function loadTemplate(name) {
  let content = cache.get(name);
  if (content === undefined) {
    content = readFileSync(new URL('./' + name, import.meta.url), 'utf8');
    cache.set(name, content);
  }
  return content;
}
