// Email link landing page (/auth/confirm, /auth/recover). Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIRM_TYPES, confirmCopy, destinationAfter, expiredMessage, parseConfirmType } from '../authConfirm.ts';

test('parseConfirmType acepta solo los tipos conocidos', () => {
  for (const t of CONFIRM_TYPES) assert.equal(parseConfirmType(t), t);
  for (const bad of ['', null, undefined, 'RECOVERY', 'admin', 'recovery ', 'sms', 'phone_change', '../x']) {
    assert.equal(parseConfirmType(bad), null, String(bad));
  }
});

test('parseConfirmType respeta la lista permitida (recover solo acepta recovery)', () => {
  assert.equal(parseConfirmType('recovery', ['recovery']), 'recovery');
  assert.equal(parseConfirmType('invite', ['recovery']), null);
  assert.equal(parseConfirmType('email_change', ['recovery']), null);
});

test('cada tipo tiene texto propio y nunca vacío', () => {
  for (const t of CONFIRM_TYPES) {
    const c = confirmCopy(t);
    assert.ok(c.title.length > 3 && c.description.length > 10, t);
    assert.ok(expiredMessage(t).length > 10, t);
  }
  assert.match(confirmCopy('recovery').title, /acceso/i);
  assert.match(confirmCopy('invite').title, /invitaron/i);
  assert.match(confirmCopy('email_change').title, /correo/i);
});

test('el mensaje de enlace vencido dice cómo pedir otro (y ya no manda a un administrador al recuperar)', () => {
  assert.match(expiredMessage('recovery'), /¿Olvidaste tu contraseña\?/);
  assert.doesNotMatch(expiredMessage('recovery'), /administrador/);
  assert.match(expiredMessage('invite'), /administrador/);
  assert.match(expiredMessage('email_change'), /Configuración/);
});

test('destino después de verificar', () => {
  assert.equal(destinationAfter('recovery', null), '/change-password?recovery=1');
  assert.equal(destinationAfter('invite', { new_email: null }), '/dashboard');
  assert.equal(destinationAfter('signup', undefined), '/dashboard');
  assert.equal(destinationAfter('email', null), '/dashboard');
  assert.equal(destinationAfter('magiclink', null), '/dashboard');
});

test('cambio de correo: pendiente mientras falte confirmar la otra dirección', () => {
  assert.equal(destinationAfter('email_change', { new_email: 'nuevo@x.com' }), '/settings?email=pending');
  assert.equal(destinationAfter('email_change', { new_email: null }), '/settings?email=updated');
  assert.equal(destinationAfter('email_change', { new_email: '' }), '/settings?email=updated');
  assert.equal(destinationAfter('email_change', null), '/settings?email=updated');
});
