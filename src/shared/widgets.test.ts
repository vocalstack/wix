import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transcriptionTitle } from './widgets.ts';

test('the owner-set name comes first', () => {
  assert.equal(transcriptionTitle({ name: 'On the pleasures of God', title: 'God at the Center of Grace' }), 'On the pleasures of God');
});

test('the summary title only when there is no name', () => {
  assert.equal(transcriptionTitle({ name: '  ', title: 'God at the Center of Grace' }), 'God at the Center of Grace');
  assert.equal(transcriptionTitle({ name: '' }, 'From the summary'), 'From the summary');
  assert.equal(transcriptionTitle(null, '', 'Stored'), 'Stored');
  assert.equal(transcriptionTitle(undefined), '');
});
