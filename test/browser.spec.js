import { expect, test } from '@playwright/test';

const app = 'http://localhost:8080';
const preview = 'http://127.0.0.1:8081';
const demoPassword = 'opsdesk-demo-only';
const accountPath = `${app}/api/account`;
const recoveryPath = `${accountPath}/recovery`;
const openerCheck = `${app}/opener-check`;

test.use({ browserName: 'chromium', headless: true });

function trackReports(page) {
  const requests = [];
  page.on('request', request => {
    if (request.url().startsWith(`${app}/api/reports/`)) requests.push(request.url());
  });
  return requests;
}

test('report selection and account changes require the right authorization', async ({ page, context }) => {
  const reportRequests = trackReports(page);
  await page.goto(app);
  const lessons = page.getByRole('navigation', { name: 'Lessons' });
  for (const level of [1, 2, 3]) {
    const link = lessons.getByRole('link', { name: `Level ${level}:`, exact: false });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', `#level-${level}`);
  }

  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  const reports = page.getByRole('region', { name: 'Reports' });
  const account = page.getByRole('region', { name: 'Account' });
  const signOut = account.getByRole('button', { name: 'Sign out' });
  const contact = account.locator('#recovery-email');
  await expect(signIn).toBeEnabled();
  await expect(reports).toBeHidden();
  await expect(account).toBeHidden();
  expect((await context.request.get(accountPath)).status()).toBe(401);
  expect(reportRequests).toEqual([]);

  await page.getByLabel('Email', { exact: true }).fill('alex@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill(demoPassword);
  await signIn.click();
  await expect(reports.getByRole('heading', { name: 'Weekly operations' })).toBeVisible();
  const session = (await context.cookies(app)).find(cookie => cookie.name === '__Host-opsdesk');
  expect(session).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Strict', path: '/' });
  await expect(reports.locator('#report-body')).toHaveText('Review <em>budget variance</em> this week.');
  await expect(reports.locator('#report-body em')).toHaveCount(0);

  await reports.getByRole('link', { name: 'Queue', exact: true }).click();
  await expect(reports.getByRole('heading', { name: 'Support queue' })).toBeVisible();
  for (const query of ['?report=missing', '?report=', '?report=weekly&report=queue']) {
    reportRequests.length = 0;
    await page.goto(`${app}/${query}`);
    await expect(reports.getByRole('heading', { name: 'Report unavailable' })).toBeVisible();
    await expect(signOut).toBeEnabled();
    expect(reportRequests, query).toEqual([]);
  }

  const baseline = await contact.innerText();
  const replacement = baseline === 'recovery@example.invalid'
    ? 'new-recovery@example.invalid' : 'recovery@example.invalid';
  const recoveryPassword = account.getByLabel('Current password');
  const update = account.getByRole('button', { name: 'Update recovery contact' });
  await account.getByLabel('New recovery contact').fill(replacement);
  await recoveryPassword.fill('not-the-demo-password');
  await update.click();
  await expect(account.getByRole('status')).toHaveText('Password incorrect');
  await expect(contact).toHaveText(baseline);

  await recoveryPassword.fill(demoPassword);
  await update.click();
  await expect(account.getByRole('status')).toHaveText('Recovery contact updated');
  await expect(contact).toHaveText(replacement);
  await page.reload();
  await expect(contact).toHaveText(replacement);

  const expectUnchanged = async () => {
    const stored = await context.request.get(accountPath);
    expect(stored.status()).toBe(200);
    expect((await stored.json()).recoveryEmail).toBe(replacement);
  };
  for (const headers of [{}, { Origin: preview }]) {
    const blocked = await context.request.post(recoveryPath, {
      headers,
      data: { recoveryEmail: baseline, password: demoPassword },
    });
    expect(blocked.status()).toBe(403);
    expect(await blocked.json()).toEqual({ error: 'origin_not_allowed' });
    await expectUnchanged();
  }
  const invalid = await context.request.post(recoveryPath, {
    headers: { Origin: app },
    data: { recoveryEmail: 'not-an-address', password: demoPassword },
  });
  expect(invalid.status()).toBe(400);
  await expectUnchanged();

  await signOut.click();
  await expect(signIn).toBeVisible();
  await expect(account).toBeHidden();
  await expect(reports).toBeHidden();
  expect((await context.request.get(accountPath)).status()).toBe(401);
});

test('oversized cookies produce a fixed rejection without a report fetch or retry', async ({ page, context }) => {
  const reportRequests = trackReports(page);
  const accountRequests = [];
  page.on('request', request => {
    if (request.url() === accountPath) accountRequests.push(request);
  });
  // Ordinary synthetic preference cookie; the 2,048-byte limit applies to the header as a whole.
  await context.addCookies([{ name: 'lab_padding', value: 'x'.repeat(2037), url: app }]);
  const rejection = page.waitForResponse(response => response.url() === accountPath);
  await page.goto(app);
  expect((await rejection).status()).toBe(431);
  await expect(page.locator('#workspace-status')).toHaveText(
    'Request rejected: cookie header too large. Clear site data or use a fresh browser profile.',
  );
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  expect(accountRequests).toHaveLength(1);
  expect(reportRequests).toEqual([]);
});

test('Chromium accepts the vendor signal, blocks the frame and severs the opener', async ({ page, context }) => {
  expect((await context.request.get(`${preview}/api/account`)).status()).toBe(404);
  await page.goto(app);
  const vendor = page.locator('iframe[title="Vendor preview"]');
  await expect(vendor).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
  await expect(vendor.contentFrame().getByRole('heading', { name: 'Vendor preview' })).toBeVisible();
  await expect(page.getByText('Preview ready', { exact: true })).toBeVisible();

  const target = await context.request.get(openerCheck);
  expect(target.status()).toBe(200);
  expect(target.headers()['content-type']).toContain('text/html');
  expect(target.headers()['content-security-policy']).toContain("frame-ancestors 'none'");

  await page.getByRole('link', { name: 'Open isolation exercise' }).click();
  await expect(page).toHaveURL(`${preview}/isolation`);
  const isolationFrame = page.locator('iframe[title="Frame isolation check"]');
  await expect(isolationFrame).toHaveAttribute('src', openerCheck);
  await expect.poll(() => page.frames().find(frame => frame.parentFrame() === page.mainFrame())?.url())
    .toMatch(/^chrome-error:/);
  await expect(isolationFrame.contentFrame().getByRole('heading', { name: 'Opener check' })).toHaveCount(0);

  const [popup, popupResponse] = await Promise.all([
    context.waitForEvent('page'),
    context.waitForEvent('response', response => response.url() === openerCheck && response.request().isNavigationRequest()),
    page.getByRole('button', { name: 'Open account help window' }).click(),
  ]);
  await expect(popup).toHaveURL(openerCheck);
  await expect(popup.getByRole('heading', { name: 'Opener check' })).toBeVisible();
  await expect(popup.getByRole('status')).toHaveText('Opener isolated');
  expect(await popup.evaluate(() => window.opener === null)).toBe(true);
  expect(await popupResponse.headerValue('Cross-Origin-Opener-Policy')).toBe('same-origin');
});
