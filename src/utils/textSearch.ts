export interface TextMatchRange {
  start: number;
  end: number;
}

function normalizeChar(ch: string): string {
  return ch
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function findTextOccurrences(text: string, rawQuery: string): TextMatchRange[] {
  const cleanQuery = rawQuery.trim();
  if (!text || !cleanQuery) return [];

  const normQuery = Array.from(cleanQuery).map(normalizeChar).join('');
  if (!normQuery) return [];

  let normText = '';
  const origStartMap: number[] = [];
  const origEndMap: number[] = [];

  let i = 0;
  for (const ch of text) {
    const chLen = ch.length;
    const norm = normalizeChar(ch);
    for (let k = 0; k < norm.length; k++) {
      normText += norm[k];
      origStartMap.push(i);
      origEndMap.push(i + chLen);
    }
    i += chLen;
  }

  const matches: TextMatchRange[] = [];
  let searchFrom = 0;
  while (searchFrom <= normText.length - normQuery.length) {
    const idx = normText.indexOf(normQuery, searchFrom);
    if (idx === -1) break;
    const start = origStartMap[idx];
    const end = origEndMap[idx + normQuery.length - 1];
    matches.push({ start, end });
    searchFrom = idx + Math.max(1, normQuery.length);
  }

  return matches;
}

export function buildMatchSnippet(
  text: string,
  start: number,
  end: number,
  beforeChars = 36,
  afterChars = 54
): { before: string; match: string; after: string } {
  const rawBefore = text.slice(Math.max(0, start - beforeChars), start).replace(/\s+/g, ' ');
  const rawAfter = text.slice(end, Math.min(text.length, end + afterChars)).replace(/\s+/g, ' ');
  return {
    before: (start > beforeChars ? '...' : '') + rawBefore,
    match: text.slice(start, end),
    after: rawAfter + (end + afterChars < text.length ? '...' : ''),
  };
}

export function selectMatchInInput(
  el: HTMLInputElement | HTMLTextAreaElement,
  start: number,
  end: number
) {
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.focus({ preventScroll: true });
  try {
    el.setSelectionRange(start, end);
  } catch {
    return;
  }

  if (el instanceof HTMLTextAreaElement && el.scrollHeight > el.clientHeight) {
    const val = el.value;
    const totalLines = Math.max(1, val.split('\n').length);
    const linesBefore = val.slice(0, start).split('\n').length - 1;
    const approxRatio = linesBefore / totalLines;
    el.scrollTop = Math.max(0, approxRatio * el.scrollHeight - el.clientHeight / 2);
  }
}
