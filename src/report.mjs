import { THEMES, TRICKS, WANTS } from './tricks.mjs';

// What a decoy sends back: the report, plus the email's own words for the case file.
export function checkReading(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Bad decoy report: not JSON');
  }
  const report = checkReport(JSON.stringify(data?.report ?? null));
  const { from, subject, text: words, cut } = data.original ?? {};
  if (![[from, 300], [subject, 1000], [words, 100_000]].every(([value, max]) => typeof value === 'string' && value.length <= max)) {
    throw new Error('Bad decoy report: original words');
  }
  return { report, original: { from, subject, text: words, cut: cut !== false } };
}

// The decoy has read hostile text, so its report is not trusted. Only known
// values in the expected shape get through, and everything else is dropped.
export function checkReport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Bad decoy report: not JSON');
  }
  const need = (ok, what) => {
    if (!ok) throw new Error(`Bad decoy report: ${what}`);
  };
  const words = (value, max) => typeof value === 'string' && value.length <= max;
  const list = (value, max) => Array.isArray(value) && value.length <= max;

  need(data && typeof data === 'object', 'not an object');
  need(data.version === 1, 'version');
  need(['scam', 'suspicious', 'no-tricks-found'].includes(data.verdict), 'verdict');
  need(THEMES.includes(data.theme), 'theme');
  need(words(data.senderDomain, 300), 'sender');
  need(list(data.signs, 10) && data.signs.every((s) => s && Object.hasOwn(TRICKS, s.id) && words(s.evidence, 140)), 'signs');
  need(new Set(data.signs.map((s) => s.id)).size === data.signs.length, 'repeated signs');
  need(list(data.wants, 9) && data.wants.every((w) => typeof w === 'string' && Object.hasOwn(WANTS, w)), 'wants');
  need(list(data.links, 10) && data.links.every((l) => l && words(l.shown, 300) && words(l.goesTo, 300)), 'links');
  need(list(data.attachments, 50) && data.attachments.every((a) => a && words(a.type, 8)), 'attachments');
  need(Number.isInteger(data.imagesRemoved), 'images');

  return {
    version: 1,
    verdict: data.verdict,
    theme: data.theme,
    senderDomain: data.senderDomain,
    signs: data.signs.map(({ id, evidence }) => ({ id, evidence })),
    wants: [...data.wants],
    links: data.links.map(({ shown, goesTo, disguised }) => ({ shown, goesTo, disguised: disguised === true })),
    attachments: data.attachments.map(({ type, risky }) => ({ type, risky: risky === true })),
    imagesRemoved: data.imagesRemoved,
    madeUp: data.madeUp === true,
  };
}
