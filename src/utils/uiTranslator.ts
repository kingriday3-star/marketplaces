// Whole-app language consistency safety net.
//
// Much of the shop already renders through t()/conditionals, but some
// surfaces (admin/agent dashboards, product form, parts of profile/auth)
// contain hardcoded Bengali or English strings. This layer translates any
// remaining hardcoded UI text in the DOM so the selected language applies
// everywhere: English selected = no Bengali UI text, Bengali selected = no
// English UI text, other languages fall back to English (never random
// Bengali). Product names / user content are not in the dictionary, and
// elements can opt out with data-no-translate.
import { BN_TO_EN, EN_TO_BN } from './uiDictionary';
import { getSavedLanguage, LANGUAGE_CHANGE_EVENT } from './i18n';

const BENGALI_RE = /[\u0980-\u09FF]/;
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

type Dict = Record<string, string>;

function sortedEntries(dict: Dict): [string, string][] {
  return Object.entries(dict)
    .filter(([k, v]) => k && v && k !== v)
    .sort((a, b) => b[0].length - a[0].length);
}

const BN_ENTRIES = sortedEntries(BN_TO_EN);
const EN_ENTRIES = sortedEntries(EN_TO_BN);

function dictFor(lang: string): [string, string][] | null {
  const base = (lang || 'en').split('-')[0].toLowerCase();
  if (base === 'bn') return EN_ENTRIES;
  // English and every other language: clear any hardcoded Bengali to English.
  // (Screens with real ar/hi/ur translations already render in those
  // languages and contain no Bengali, so they are untouched.)
  return BN_ENTRIES;
}

export function translateUiText(text: string, lang: string): string {
  if (!text || !text.trim()) return text;
  const base = (lang || 'en').split('-')[0].toLowerCase();
  const entries = dictFor(lang);
  if (!entries) return text;
  // Fast paths: nothing to do if script already matches.
  if (base !== 'bn' && !BENGALI_RE.test(text)) return text;
  let out = text;
  for (const [from, to] of entries) {
    if (!out.includes(from)) continue;
    // Word-boundary aware replacement so short fragments never mangle
    // longer words (e.g. a fragment inside another Bengali word).
    let result = '';
    let idx = 0;
    while (true) {
      const at = out.indexOf(from, idx);
      if (at === -1) { result += out.slice(idx); break; }
      const before = at > 0 ? out[at - 1] : '';
      const after = out[at + from.length] || '';
      const beforeOk = !before || !/[\u0980-\u09FFA-Za-z]/.test(before) || /[0-9\u09E6-\u09EF]/.test(before);
      const afterOk = !after || !/[\u0980-\u09FFA-Za-z]/.test(after);
      if (beforeOk && afterOk) {
        result += out.slice(idx, at) + to;
        idx = at + from.length;
      } else {
        result += out.slice(idx, at + 1);
        idx = at + 1;
      }
    }
    out = result;
  }
  if (base !== 'bn') {
    // Bengali digits -> Latin digits in English/other UI.
    out = out.replace(/[\u09E6-\u09EF]/g, (d) => String(BN_DIGITS.indexOf(d)));
  }
  return out;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

function shouldSkip(node: Node): boolean {
  let el: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
  while (el && el.nodeType === Node.ELEMENT_NODE) {
    const e = el as HTMLElement;
    if (SKIP_TAGS.has(e.tagName)) return true;
    if (e.dataset && e.dataset.noTranslate !== undefined) return true;
    if (e.isContentEditable) return true;
    el = e.parentNode;
  }
  return false;
}

let installed = false;

export function installUiTranslator() {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  let lang = getSavedLanguage();
  const originals = new WeakMap<Text, string>();
  const attrOriginals = new WeakMap<Element, Map<string, string>>();
  let applying = false;

  const translateTextNode = (node: Text) => {
    if (shouldSkip(node)) return;
    const current = node.nodeValue || '';
    if (!current.trim()) return;
    let original = originals.get(node);
    if (original === undefined) {
      original = current;
      originals.set(node, original);
    }
    const next = translateUiText(original, lang);
    if (next !== current) {
      applying = true;
      node.nodeValue = next;
      applying = false;
    }
  };

  const translateAttrs = (el: Element) => {
    if (shouldSkip(el)) return;
    for (const attr of ATTRS) {
      const current = el.getAttribute(attr);
      if (!current || !current.trim()) continue;
      let map = attrOriginals.get(el);
      if (!map) {
        map = new Map();
        attrOriginals.set(el, map);
      }
      if (!map.has(attr)) map.set(attr, current);
      const next = translateUiText(map.get(attr)!, lang);
      if (next !== current) {
        applying = true;
        el.setAttribute(attr, next);
        applying = false;
      }
    }
  };

  const walk = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root as Text);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
    if (root.nodeType === Node.ELEMENT_NODE) translateAttrs(root as Element);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      if (n.nodeType === Node.TEXT_NODE) translateTextNode(n as Text);
      else translateAttrs(n as Element);
    }
  };

  const observer = new MutationObserver((mutations) => {
    if (applying) return;
    for (const m of mutations) {
      if (m.type === 'characterData') {
        const node = m.target as Text;
        if (!shouldSkip(node)) {
          const prevOriginal = originals.get(node);
          const current = node.nodeValue || '';
          // Ignore mutations caused by our own translation.
          if (prevOriginal !== undefined && translateUiText(prevOriginal, lang) === current) continue;
          // React changed the text: treat the new value as the original.
          originals.set(node, current);
          translateTextNode(node);
        }
      } else if (m.type === 'attributes') {
        const el = m.target as Element;
        const map = attrOriginals.get(el);
        if (map && m.attributeName) {
          const prevOriginal = map.get(m.attributeName);
          const current = el.getAttribute(m.attributeName) || '';
          if (prevOriginal !== undefined && translateUiText(prevOriginal, lang) === current) continue;
          map.delete(m.attributeName);
        }
        translateAttrs(el);
      } else {
        m.addedNodes.forEach((n) => walk(n));
      }
    }
  });

  const start = () => {
    walk(document.body);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
  };

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);

  window.addEventListener(LANGUAGE_CHANGE_EVENT, (e) => {
    lang = (e as CustomEvent<string>).detail || getSavedLanguage();
    // Re-translate everything from stored originals.
    if (document.body) walk(document.body);
  });
}
