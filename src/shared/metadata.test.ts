import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanMapping, DEFAULT_MAPPING, desiredFor, metadataLines, metadataPatch, parseFilter, publicColumns, stamp, tagPlan } from './metadata.ts';

const file = { id: 'abc_123.mp3', name: ' Sunday service ', url: 'https://static.wixstatic.com/mp3/abc.mp3', createdAt: '2026-11-30T10:20:30.456Z', labels: ['Sermons', 'vocalstack-upload', 'sermons', '_hidden'] };

test('the default mapping sends the file id as externalId and nothing else', () => {
  assert.deepEqual(desiredFor(file, DEFAULT_MAPPING), { metadata: { externalId: 'abc_123.mp3' }, tags: [] });
});

test('every mapped source lands in its key', () => {
  const m = cleanMapping({ externalUrl: 'fileUrl', recordedAt: 'uploadedAt', description: 'fileName', location: ' Lisbon ', event: 'Retreat', license: 'CC BY 4.0', custom: [{ key: 'series', value: 'Advent' }, { key: 'event', value: 'x' }, { key: 'Series', value: 'dup' }, { key: '9bad', value: 'x' }], tags: ['Sermons', 'sermons', 'Website'], labelsAsTags: true });
  const d = desiredFor(file, m);
  assert.deepEqual(d.metadata, { externalId: 'abc_123.mp3', externalUrl: file.url, recordedAt: '2026-11-30T10:20:30Z', description: 'Sunday service', location: 'Lisbon', event: 'Retreat', license: 'CC BY 4.0', custom: { series: 'Advent' } });
  assert.deepEqual(d.tags, ['Sermons', 'Website']);
});

test('externalId off leaves it out; a non-https url is not sent', () => {
  const d = desiredFor({ ...file, url: 'http://x' }, cleanMapping({ externalId: 'off', externalUrl: 'fileUrl' }));
  assert.deepEqual(d.metadata, {});
});

test('cleanMapping keeps the base for missing keys and refuses unknown values', () => {
  const base = cleanMapping({ event: 'Kept', tags: ['A'] });
  const m = cleanMapping({ externalId: 'nonsense' }, base);
  assert.equal(m.externalId, 'fileId');
  assert.equal(m.event, 'Kept');
  assert.deepEqual(m.tags, ['A']);
});

test('metadataPatch sends everything the first time and only changes after', () => {
  const first = { externalId: 'f1', event: 'E', custom: { series: 'A' } };
  assert.deepEqual(metadataPatch(first, null), first);
  assert.deepEqual(metadataPatch(first, first), {});
  assert.deepEqual(metadataPatch({ externalId: 'f1', location: 'L', custom: { speaker: 'B' } }, first), { event: null, location: 'L', custom: { speaker: 'B', series: null } });
});

test('tagPlan adds what is missing and removes only tags it sent before', () => {
  assert.deepEqual(tagPlan(['Sermons', 'Manual'], ['sermons', 'Website'], []), { add: ['Website'], remove: [] });
  assert.deepEqual(tagPlan(['Sermons', 'Manual', 'Old'], ['Sermons'], ['Old', 'Sermons', 'Gone']), { add: [], remove: ['Old'] });
});

test('stamp ignores key order and tag case', () => {
  assert.equal(stamp({ metadata: { event: 'a', location: 'b' }, tags: ['X', 'y'] }), stamp({ metadata: { location: 'b', event: 'a' }, tags: ['Y', 'x'] }));
  assert.notEqual(stamp({ metadata: { event: 'a' }, tags: [] }), stamp({ metadata: { event: 'b' }, tags: [] }));
});

test('metadataLines shows public fields to visitors and every field to the owner', () => {
  const fields = [
    { key: 'recordedAt', label: 'Recorded', type: 'datetime', public: true, system: true, position: 0 },
    { key: 'externalId', label: 'External id', type: 'text', public: false, system: true, position: 4 },
    { key: 'preacher', label: 'Preacher', type: 'text', public: true, system: false, position: 8 },
    { key: 'live', label: 'Live', type: 'boolean', public: false, system: false, position: 9 },
  ];
  const md = { recordedAt: '2026-11-30T10:20:30Z', externalId: 'f1', custom: { Preacher: 'Ana', live: true, stray: ['a', 'b'] } };
  assert.deepEqual(metadataLines(md, fields, true), [
    { key: 'recordedAt', label: 'Recorded', type: 'datetime', value: '2026-11-30 10:20:30 Z' },
    { key: 'preacher', label: 'Preacher', type: 'text', value: 'Ana' },
  ]);
  assert.deepEqual(metadataLines(md, fields, false).map((l) => `${l.label}=${l.value}`), ['Recorded=2026-11-30 10:20:30 Z', 'External id=f1', 'Preacher=Ana', 'Live=Yes', 'stray=a, b']);
});

test('parseFilter reads key=value', () => {
  assert.deepEqual(parseFilter(' series = Advent 2026 '), { key: 'series', value: 'Advent 2026' });
  assert.deepEqual(parseFilter('event:Retreat'), { key: 'event', value: 'Retreat' });
  assert.equal(parseFilter('no value'), null);
  assert.equal(parseFilter(''), null);
});

test('publicColumns copies only public fields into the CMS columns', () => {
  const fields = [
    { key: 'event', label: 'Event', type: 'text', public: true, system: true, position: 2 },
    { key: 'externalId', label: 'External id', type: 'text', public: false, system: true, position: 4 },
    { key: 'episode', label: 'Episode', type: 'number', public: true, system: true, position: 6 },
    { key: 'preacher', label: 'Preacher', type: 'text', public: true, system: false, position: 8 },
    { key: 'notes', label: 'Notes', type: 'long_text', public: false, system: false, position: 9 },
  ];
  const c = publicColumns({ event: 'Retreat', externalId: 'f1', episode: 12, custom: { Preacher: 'Ana', notes: 'private' } }, fields);
  assert.deepEqual(c, { recordedAt: '', location: '', event: 'Retreat', description: '', externalId: '', externalUrl: '', episode: 12, license: '', metadata: { preacher: 'Ana' } });
  assert.deepEqual(publicColumns(null, fields).metadata, {});
});
