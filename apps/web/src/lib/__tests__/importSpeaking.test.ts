// Importer: the speaking practice block. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBlocks } from '../lessonImport.ts';

function build(block: unknown, root: 'content' | 'quiz' = 'content') {
  const errors: string[] = [];
  const out = buildBlocks(
    [block],
    { errors, files: new Map(), resolveFile: (file: string) => `https://cdn.test/${file}`, newId: (path: string) => path },
    root
  );
  return { out, errors };
}

test('speaking: la frase basta; el audio del profesor es opcional', () => {
  const { out, errors } = build({ type: 'speaking', phrases: [{ text: 'I am here.' }, { text: 'You are here.', tip: 'x', file: 'frase.mp3' }] });
  assert.deepEqual(errors, []);
  assert.deepEqual(out[0].data, {
    prompt: 'Escucha, repite y compara.',
    phrases: [
      { text: 'I am here.', tip: '', audioUrl: '' },
      { text: 'You are here.', tip: 'x', audioUrl: 'https://cdn.test/frase.mp3' },
    ],
  });
});

test('speaking: rechaza frases vacías, claves desconocidas y dos audios a la vez', () => {
  assert.ok(build({ type: 'speaking', phrases: [] }).errors.length > 0);
  assert.ok(build({ type: 'speaking', phrases: [{ text: ' ' }] }).errors.length > 0);
  assert.ok(build({ type: 'speaking', phrases: [{ text: 'a', audio: 'x.mp3' }] }).errors.length > 0);
  assert.ok(build({ type: 'speaking', phrases: [{ text: 'a', file: 'x.mp3', url: 'https://a.test/x.mp3' }] }).errors.length > 0);
});

test('speaking es práctica: no entra en la Evaluación', () => {
  assert.match(build({ type: 'speaking', phrases: [{ text: 'a' }] }, 'quiz').errors.join(' '), /no se puede usar en "quiz"/);
});
