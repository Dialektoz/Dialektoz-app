// cefrLabel: the display label of a level code. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cefrLabel } from '../learning.ts';

test('los códigos CEFR de siempre', () => {
  assert.equal(cefrLabel('A1'), 'Principiante');
  assert.equal(cefrLabel('A2'), 'Elemental');
  assert.equal(cefrLabel('B1'), 'Intermedio');
  assert.equal(cefrLabel('B2'), 'Intermedio alto');
  assert.equal(cefrLabel('C1'), 'Avanzado');
  assert.equal(cefrLabel('C2'), 'Maestría');
  assert.equal(cefrLabel('a1'), 'Principiante');
});

test('un código dividido usa el prefijo CEFR (antes de "." "-" o espacio)', () => {
  assert.equal(cefrLabel('A1.1'), 'Principiante');
  assert.equal(cefrLabel('A1.2'), 'Principiante');
  assert.equal(cefrLabel('a1-2'), 'Principiante');
  assert.equal(cefrLabel('A1 Kids'), 'Principiante');
  assert.equal(cefrLabel('B2.1'), 'Intermedio alto');
  assert.equal(cefrLabel('c1-b'), 'Avanzado');
  assert.equal(cefrLabel('  A2.1 '), 'Elemental');
});

test('lo que no es CEFR sigue siendo "Nivel"', () => {
  assert.equal(cefrLabel('BEGINNER'), 'Nivel');
  assert.equal(cefrLabel('KIDS'), 'Nivel');
  assert.equal(cefrLabel('KIDS.1'), 'Nivel');
  assert.equal(cefrLabel(''), 'Nivel');
  assert.equal(cefrLabel(undefined as unknown as string), 'Nivel');
  assert.equal(cefrLabel(null as unknown as string), 'Nivel');
});
