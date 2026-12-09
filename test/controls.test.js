import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSessionCookie } from '../src/session-cookie.js';
import { isPreviewReady } from '../public/preview-message.js';

const id = 'a0'.repeat(32);
const session = '__Host-opsdesk=' + id;

test('absent and unrelated cookie names do not provide a session', () => {
  assert.deepEqual(readSessionCookie(undefined), { status: 'absent' });
  assert.deepEqual(readSessionCookie('prefix' + session + '; __Host-opsdesk-extra=other'), { status: 'absent' });
});

test('one exact cookie name with a lowercase hexadecimal ID provides the session', () => {
  assert.deepEqual(readSessionCookie('theme=night; ' + session), { status: 'present', id });
});

test('a malformed, bare or duplicate session cookie is invalid', () => {
  for (const header of ['__Host-opsdesk=bad', '__Host-opsdesk=' + id.toUpperCase(), '__Host-opsdesk', session + '; ' + session]) {
    assert.deepEqual(readSessionCookie(header), { status: 'invalid' });
  }
});

test('the cookie header limit counts decoded Latin-1 bytes', () => {
  const prefix = session + '; note=';
  const limit = prefix + 'é'.repeat(2048 - prefix.length);
  assert.deepEqual(readSessionCookie(limit), { status: 'present', id });
  assert.deepEqual(readSessionCookie(limit + 'é'), { status: 'oversized' });
});

const previewOrigin = 'http://127.0.0.1:8081';
const previewWindow = {};
const readyEvent = {
  origin: previewOrigin,
  source: previewWindow,
  data: { type: 'opsdesk.preview.ready' },
};

test('accepts the exact ready signal from the expected preview window', () => {
  assert.equal(isPreviewReady(readyEvent, previewOrigin, previewWindow), true);
});

test('rejects ready signals with the wrong origin, window, or shape', () => {
  const invalidEvents = [
    { ...readyEvent, origin: 'http://localhost:8080' },
    { ...readyEvent, source: {} },
    { ...readyEvent, source: null },
    { ...readyEvent, data: null },
    { ...readyEvent, data: [] },
    { ...readyEvent, data: { type: 'opsdesk.preview.other' } },
    { ...readyEvent, data: { type: 'opsdesk.preview.ready', text: 'extra' } },
    { ...readyEvent, data: { type: 'opsdesk.preview.ready', [Symbol()]: 'extra' } },
    { ...readyEvent, data: Object.create(readyEvent.data) },
  ];
  for (const event of invalidEvents) {
    assert.equal(isPreviewReady(event, previewOrigin, previewWindow), false);
  }
  assert.equal(isPreviewReady(readyEvent, previewOrigin, null), false);
  assert.equal(isPreviewReady({ ...readyEvent, source: undefined }, previewOrigin, undefined), false);
});
