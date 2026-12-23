import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  EmojiPickerPopover,
  EMOJI_CATEGORIES,
  filterEmojisByQuery,
} from '../src/components/EmojiPickerPopover';

test('EmojiPickerPopover não renderiza quando fechado e abre com abas e busca quando aberto', () => {
  const closedHtml = renderToStaticMarkup(
    <EmojiPickerPopover
      isOpen={false}
      darkMode={true}
      onSelectEmoji={() => {}}
      onClose={() => {}}
    />
  );
  assert.equal(closedHtml, '');

  const openDarkHtml = renderToStaticMarkup(
    <EmojiPickerPopover
      isOpen={true}
      darkMode={true}
      onSelectEmoji={() => {}}
      onClose={() => {}}
    />
  );
  assert.match(openDarkHtml, /id="emoji-picker-popover"/);
  assert.match(openDarkHtml, /id="emoji-search-input"/);
  assert.match(openDarkHtml, /Carinhas/);
  assert.match(openDarkHtml, /😀/);

  const openLightHtml = renderToStaticMarkup(
    <EmojiPickerPopover
      isOpen={true}
      darkMode={false}
      onSelectEmoji={() => {}}
      onClose={() => {}}
    />
  );
  assert.match(openLightHtml, /id="emoji-picker-popover"/);
  assert.match(openLightHtml, /bg-white/);
});

test('filterEmojisByQuery busca em português ignorando acentos e maiúsculas', () => {
  assert.ok(EMOJI_CATEGORIES.length >= 6);
  const pixMatches = filterEmojisByQuery('pix');
  assert.ok(pixMatches.some((e) => e.char === '💰' || e.char === '🔑'));

  const coracaoMatches = filterEmojisByQuery('CORACAO');
  assert.ok(coracaoMatches.some((e) => e.char === '❤️'));

  const emptyMatches = filterEmojisByQuery('   ');
  assert.equal(emptyMatches.length, 0);
});
