import { expect, test } from '@playwright/test';

test('a parent sees a lesson appear without reloading', async ({ page, request }) => {
  const email = (who: string) => `${who}-${Date.now()}@example.com`;
  const password = 'test-only-password';
  const [admin, parent] = [email('admin'), email('parent')];

  const { token } = await (await request.post('/auth/register', {
    data: { institutionName: 'Sample Institution', name: 'Admin', email: admin, password },
  })).json();
  const headers = { authorization: `Bearer ${token}` };
  const { id: parentId } = await (await request.post('/users', {
    headers, data: { name: 'Parent', email: parent, password, role: 'parent' },
  })).json();
  const { id: studentId } = await (await request.post('/students', {
    headers, data: { name: 'Sample Student', parentId },
  })).json();

  await page.goto('/dashboard.html');
  await page.getByLabel('Email').fill(parent);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('status')).toHaveText('Live');
  await expect(page.getByText('Sample Student: today 0 sabaq')).toBeVisible();

  await request.post(`/students/${studentId}/logs`, { headers, data: { track: 'sabaq', pages: 1.5 } });

  await expect(page.getByText('Sample Student: 1.5 page(s) of sabaq')).toBeVisible();
  await expect(page.getByText('Sample Student: today 1.5 sabaq')).toBeVisible();
});
