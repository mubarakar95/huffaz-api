import { hashPassword, verifyPassword } from './password.js';

it('verifies only the right password and salts each hash', async () => {
  const hash = await hashPassword('correct horse');
  expect(await verifyPassword('correct horse', hash)).toBe(true);
  expect(await verifyPassword('wrong horse', hash)).toBe(false);
  expect(await verifyPassword('correct horse', 'garbage')).toBe(false);
  expect(await hashPassword('correct horse')).not.toBe(hash);
});
