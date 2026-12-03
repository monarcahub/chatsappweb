import { QuickReply } from '../types';

export const QUICK_REPLY_SHORTCUT_REGEX = /^[a-z0-9][a-z0-9._-]{0,59}$/;

export interface SlashTriggerMatch {
  query: string;
  startIndex: number;
  endIndex: number;
  rawToken: string;
}

/**
 * Normaliza o atalho digitado no cadastro/edição:
 * remove barras iniciais, acentos, espaços viram hifens e força minúsculas.
 */
export function normalizeQuickReplyShortcutInput(raw: string): string {
  const withoutDiacritics = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  return withoutDiacritics
    .trim()
    .replace(/^\/+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 60);
}

export function isValidQuickReplyShortcut(shortcut: string): boolean {
  return QUICK_REPLY_SHORTCUT_REGEX.test(shortcut);
}

/**
 * Detecta o gatilho "/" apenas no início do texto ou após espaço/quebra de linha.
 * Evita disparos falsos em URLs (https://...), datas (12/05/2026) ou palavras com barra.
 */
export function detectSlashTrigger(
  text: string,
  cursorPosition: number
): SlashTriggerMatch | null {
  if (!text || cursorPosition <= 0 || cursorPosition > text.length) {
    return null;
  }

  const beforeCursor = text.slice(0, cursorPosition);
  const match = beforeCursor.match(/(?:^|[\s\n])(\/([^\s/]*))$/);
  if (!match) {
    return null;
  }

  const rawToken = match[1];
  const query = match[2] ?? '';
  const startIndex = beforeCursor.length - rawToken.length;

  return {
    query,
    startIndex,
    endIndex: cursorPosition,
    rawToken,
  };
}

/**
 * Filtra localmente respostas rápidas por nome ou atalho, priorizando correspondência exata e prefixo.
 */
export function filterQuickReplies(
  items: QuickReply[],
  rawQuery: string
): QuickReply[] {
  const q = rawQuery.trim().toLowerCase().replace(/^\/+/, '');
  if (!q) {
    return items;
  }

  const scored: Array<{ item: QuickReply; score: number }> = [];

  for (const item of items) {
    const shortcut = item.shortcut.toLowerCase();
    const name = item.name.toLowerCase();

    if (shortcut === q) {
      scored.push({ item, score: 0 });
    } else if (shortcut.startsWith(q)) {
      scored.push({ item, score: 1 });
    } else if (name.startsWith(q)) {
      scored.push({ item, score: 2 });
    } else if (shortcut.includes(q)) {
      scored.push({ item, score: 3 });
    } else if (name.includes(q)) {
      scored.push({ item, score: 4 });
    }
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.item.shortcut.localeCompare(b.item.shortcut);
  });

  return scored.map((entry) => entry.item);
}
