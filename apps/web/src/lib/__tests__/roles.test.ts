// Who may delete whom from /admin/users. Run with `npm test`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canDeleteUser } from '../../app/admin/roles.ts';

const STUDENT_ROLES = ['free', 'premium', 'student_premium'];

test('un superadmin puede eliminar a profesores y estudiantes, y a un admin', () => {
  for (const target of ['teacher', ...STUDENT_ROLES, 'admin']) {
    assert.equal(canDeleteUser('superadmin', target), true, target);
  }
});

test('un admin puede eliminar a profesores y estudiantes, pero no a otro admin', () => {
  for (const target of ['teacher', ...STUDENT_ROLES]) {
    assert.equal(canDeleteUser('admin', target), true, target);
  }
  assert.equal(canDeleteUser('admin', 'admin'), false);
});

test('nadie puede eliminar a un superadmin', () => {
  for (const actor of ['superadmin', 'admin', 'teacher', 'free', 'premium', 'student_premium']) {
    assert.equal(canDeleteUser(actor, 'superadmin'), false, actor);
  }
});

test('profesores y estudiantes no pueden eliminar a nadie', () => {
  for (const actor of ['teacher', ...STUDENT_ROLES, '', 'cualquier-cosa']) {
    for (const target of ['teacher', 'admin', ...STUDENT_ROLES]) {
      assert.equal(canDeleteUser(actor, target), false, `${actor} -> ${target}`);
    }
  }
});
