#!/usr/bin/env node
/**
 * Kosh Automated Playwright E2E Smoke Suite
 * Covers:
 *   1. Onboarding wizard (Step 1 -> 4)
 *   2. Dashboard load & zero horizontal overflow (1440x900)
 *   3. In-session Lock -> PinLockScreen -> keypad unlock
 *   4. Cold reload while at-rest AES-256-GCM sealed -> PinLockScreen (NOT Onboarding!) -> keyboard DEK unlock
 *   5. Tablet (768x1024) & Mobile (390x844) layout overflow check
 *   6. Zero console errors
 *
 * Requires Playwright installed or `KOSH_E2E_URL` pointing to a running server.
 */
import { createRequire } from 'node:module';

const BASE_URL = process.env.KOSH_E2E_URL || 'http://127.0.0.1:4173';
const require = createRequire(import.meta.url);

// Hard watchdog: never hang indefinitely (the suite previously ran for hours
// when a step stalled). Fails fast so CI surfaces the stall in minutes.
const WATCHDOG_MS = Number(process.env.KOSH_E2E_TIMEOUT_MS || 120_000);
const watchdog = setTimeout(() => {
  console.error(`E2E watchdog: exceeded ${WATCHDOG_MS}ms, aborting.`);
  process.exit(1);
}, WATCHDOG_MS);
watchdog.unref?.();

async function run() {
  let playwright;
  try {
    playwright = require('playwright');
  } catch {
    console.error(
      'Playwright package not found in node_modules. Install it in CI or run `npx playwright test`.'
    );
    process.exit(1);
  }

  const browser = await playwright.chromium.launch({ headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    // Default timeout for every action/wait below unless a step overrides it.
    page.setDefaultTimeout(15_000);
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('#onb-legal-name', { timeout: 15_000 });
    await page.fill('#onb-legal-name', 'Pokhara Traders Pvt. Ltd.');
    await page.fill('#onb-pan', '600123456');
    await page.fill('#onb-address', 'Lakeside-6, Pokhara');
    await page.fill('#onb-phone', '+977-9801234567');
    await page.getByRole('button', { name: /Continue|Next/i }).click();

    await page.waitForSelector('#onb-open-cash');
    await page.fill('#onb-open-cash', '50000');
    await page.getByRole('button', { name: /Continue|Next/i }).click();

    await page.waitForSelector('#onb-owner-name');
    await page.fill('#onb-owner-name', 'Saroj Poudel');
    await page.fill('#onb-owner-pin', '2580');
    await page.fill('#onb-owner-pin-confirm', '2580');
    await page.getByRole('button', { name: /Continue|Next/i }).click();

    await page.getByRole('button', { name: /Register & Open Kosh/i }).click();
    await page.waitForSelector('text=Pokhara Traders', { timeout: 15_000 });

    const assertNoOverflow = async (label) => {
      const dim = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
      }));
      if (dim.sw > dim.iw) {
        throw new Error(`Horizontal overflow on ${label}: scrollWidth=${dim.sw} innerWidth=${dim.iw}`);
      }
    };

    await assertNoOverflow('desktop-overview');

    await page.locator("button[aria-label='Lock workspace with PIN']").click();
    await page.waitForSelector('text=Kosh Session Locked', { timeout: 5_000 });
    for (const d of ['2', '5', '8', '0']) {
      await page.getByRole('button', { name: d, exact: true }).click();
    }
    await page.getByRole('button', { name: /Unlock/i }).click();
    await page.waitForSelector('text=Cash & Bank', { timeout: 15_000 });

    // Cold reload while sealed must show PinLockScreen, never OnboardingWizard
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('text=Kosh Session Locked', { timeout: 15_000 });
    const onboardVisible = await page.locator('#onb-legal-name').isVisible().catch(() => false);
    if (onboardVisible) throw new Error('OnboardingWizard rendered on sealed reload.');
    await page.keyboard.type('2580');
    await page.keyboard.press('Enter');
    await page.waitForSelector('text=50,000.00', { timeout: 15_000 });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(150);
    await assertNoOverflow('laptop-1280-overview');

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(200);
    await assertNoOverflow('tablet-overview');

    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    await assertNoOverflow('mobile-375-overview');
    const stickyRatio = await page.evaluate(() => {
      const vh = window.innerHeight || 1;
      const fixedNodes = Array.from(document.querySelectorAll('header, nav')).filter((el) => {
        const pos = window.getComputedStyle(el).position;
        return pos === 'fixed' || pos === 'sticky';
      });
      const totalPx = fixedNodes.reduce((sum, el) => sum + el.getBoundingClientRect().height, 0);
      return totalPx / vh;
    });
    if (stickyRatio > 0.15) {
      throw new Error(`Mobile sticky chrome exceeds cap: ${(stickyRatio * 100).toFixed(1)}%`);
    }

    if (errors.length > 0) {
      throw new Error(`Console/page errors detected:\n${errors.join('\n')}`);
    }
    console.log('E2E golden suite PASSED (0 errors, 0 overflow, 375/768/1280/1440 verified).');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
