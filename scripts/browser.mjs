import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { existsSync, readFileSync } from 'node:fs';
const base = 'http://127.0.0.1:3291';
for (let n = 0; n < 80; n++) {
  if ((await fetch(base + '/api/auth/config').catch(() => undefined))?.ok) break;
  await delay(150);
}
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({
  executablePath: existsSync(chromium.executablePath()) ? undefined : chrome,
  headless: true,
});
const capture = process.env.OPSDESK_CAPTURE === '1';
const film = process.env.OPSDESK_VIDEO === '1';
const viewport = { width: 1440, height: 940 };
const page = await browser.newPage({
  viewport,
  locale: 'ru-RU',
  recordVideo: film
    ? { dir: resolve('node_modules/.cache/opsdesk-video'), size: viewport }
    : undefined,
});
const hold = async (seconds) => {
  if (film) await delay(seconds * 1000);
};

page.setDefaultTimeout(4500);
const errors = [];
page.on('pageerror', (err) => errors.push(err.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const text = (value) => page.getByText(value, { exact: true }).first();
const nav = (name) => page.getByRole('link', { name, exact: true }).first().click();
const click = (name) => button(name).first().click();
const close = () => click('Закрыть панель');
const dialog = () => page.getByRole('dialog');
const runSelect = () => page.getByLabel('Сверка и версия');
const versions = () => runSelect().locator('option').allTextContents();
const documents = () => page.locator('tbody th button').allTextContents();
const checkTotals = async (totals) => {
  for (const [kind, value] of Object.entries(totals)) {
    const metric = await page.locator(`[data-kind="${kind}"] strong`).innerText();
    assert.equal(metric.replace(/\s+/g, ' '), value, `Сводка, показатель ${kind}`);
  }
};
const login = async (user) => {
  await page.getByLabel('Учётная запись').selectOption(user);
  await hold(1);
  await click('Войти');
  await page.getByRole('heading', { name: 'Сверка выплат' }).waitFor();
};
const logout = async () => {
  await click('Выйти');
  await button('Войти').waitFor();
};
const shot = async (name, target = page) => {
  if (!capture) return;
  await page.mouse.move(1, 1);
  await delay(220);
  await target.screenshot({ path: resolve('docs', name + '.png'), animations: 'disabled' });
};
const panelShot = async (name, height) => {
  if (!capture) return;
  await page.setViewportSize({ ...viewport, height });
  await dialog().evaluate((el) => el.scrollTo(0, 0));
  await shot(name, dialog());
  await page.setViewportSize(viewport);
};
try {
  await page.goto(base);
  const surface = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => globalThis.getComputedStyle(el).backgroundColor);
  const selectedTheme = async (label) => {
    const dark = label === 'Тёмная тема';
    const toggle = button(dark ? 'Светлая тема' : 'Тёмная тема');
    await toggle.waitFor();
    assert.equal(await page.getByRole('button', { name: /тема|Как на устройстве/i }).count(), 1);
    assert.equal(await toggle.locator('svg').count(), 1);
    assert.ok(await toggle.locator(dark ? '.lucide-sun' : '.lucide-moon').isVisible());
  };
  let darkSurface;
  if (!film) {
    await page.emulateMedia({ colorScheme: 'light' });
    await selectedTheme('Светлая тема');
    const lightSurface = await surface('form');
    await shot('login');
    await nav('Открыть демо');
    await text('Только просмотр').waitFor();
    await button('WB-102').first().waitFor();
    assert.equal((await versions()).length, 4);
    assert.equal(await page.locator('nav a').count(), 3);
    await click('WB-102');
    await text('История').waitFor();
    assert.equal(await dialog().locator('textarea').count(), 0);
    await click('Что проверить по документу?');
    await text('Поиск по данным и регламентам').waitFor();
    assert.equal(await page.getByText('Ответ не помог').count(), 0);
    await close();
    await nav('Задачи');
    await click('WB-104');
    await text('История').waitFor();
    assert.equal(await dialog().locator('textarea').count(), 0);
    await close();
    await nav('База знаний');
    await page.reload();
    await text('Гость').waitFor();
    await logout();
    await page.emulateMedia({ colorScheme: 'dark' });
    await selectedTheme('Тёмная тема');
    darkSurface = await surface('form');
    assert.notEqual(darkSurface, lightSurface);
    await button('Светлая тема').press('Enter');
    await selectedTheme('Светлая тема');
    await button('Войти').waitFor();
    await page.reload();
    await selectedTheme('Светлая тема');
    assert.equal(await surface('form'), lightSurface);
    await click('Тёмная тема');
    await page.emulateMedia({ colorScheme: 'light' });
    assert.equal(await surface('form'), darkSurface);
  }
  await login('accountant');
  await button('WB-102').waitFor();
  assert.equal(await page.locator('tbody tr').count(), 5);
  const shop = { expected: '120 000 ₽', paid: '101 600 ₽', difference: '-18 400 ₽', count: '3' };
  const paymentSource = '10.12.2026 · payouts.csv, строка 4';
  await checkTotals(shop);
  const originalVersions = await versions();
  if (!film) {
    assert.equal(originalVersions.length, 4);
    const row = (doc) => page.getByRole('row').filter({ has: button(doc) });
    await row('WB-102')
      .getByText(/^Новая/)
      .waitFor();
    await row('WB-103')
      .getByText(/^В работе/)
      .waitFor();
    await row('WB-104')
      .getByText(/^На проверке/)
      .waitFor();
    await nav('Задачи');
    const november = originalVersions.findIndex(
      (v) => v.includes('16.11.2026') && v.includes('v2'),
    );
    assert.ok(november >= 0);
    await runSelect().selectOption({ index: november });
    await row('WB-081').getByText('Устранено новой выгрузкой', { exact: true }).waitFor();
    await row('WB-082')
      .getByText(/^Закрыта/)
      .waitFor();
    await row('WB-083')
      .getByText(/^В работе/)
      .waitFor();
    await row('WB-084')
      .getByText(/^На проверке/)
      .waitFor();
    await row('WB-085')
      .getByText(/^Новая/)
      .waitFor();
    await shot('portfolio');
    await click('WB-083');
    await dialog()
      .getByText(/Приложите номер реестра/)
      .waitFor();
    await close();
    await nav('Сверки');
    await runSelect().selectOption({ index: 0 });
    await button('WB-102').waitFor();
    await checkTotals(shop);
  }
  if (!film) {
    await selectedTheme('Тёмная тема');
    await shot('dark');
    await click('Светлая тема');
    await shot('desktop');
    await click('Тёмная тема');
  } else await shot('desktop');
  await hold(3);
  if (!film) {
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth), 390);
    await selectedTheme('Тёмная тема');
    assert.equal(await surface('[data-kind="expected"]'), darkSurface);
    await click('Светлая тема');
    assert.notEqual(await surface('[data-kind="expected"]'), darkSurface);
    await shot('mobile');
    await click('Тёмная тема');
    await button('WB-101').press('Enter');
    await dialog()
      .getByText(/payouts.csv, строка 2/)
      .waitFor();
    await dialog()
      .getByText(/payouts.csv, строка 3/)
      .waitFor();
    assert.equal(await surface('dialog'), darkSurface);
    await shot('mobile-card');
    await page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'hidden' });
    assert.ok(await button('WB-101').evaluate((el) => el.matches(':focus')));
    await click('Светлая тема');
    for (const width of [320, 681, 768, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await page.locator('html').evaluate((el) => el.scrollWidth), width);
      assert.ok(
        await page
          .locator('table')
          .evaluate((el) => el.offsetWidth <= el.parentElement.clientWidth),
      );
    }
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.getByLabel('Тип расхождения').selectOption('missing');
    assert.deepEqual(await documents(), ['WB-103']);
    await click('WB-103');
    await dialog().getByText('В файле нет записи о платеже · payouts.csv').waitFor();
    await close();
    await page.getByLabel('Найти документ').fill('WB-102');
    await text('По этим условиям ничего не найдено.').waitFor();
    await click('Сбросить фильтры');
    assert.ok(await page.getByLabel('Найти документ').evaluate((el) => el.matches(':focus')));
    assert.equal(await page.getByLabel('Найти документ').inputValue(), '');
    assert.equal((await documents()).length, 5);
  }
  await nav('Импорт');
  const fields = page.locator('input[type=file]');
  await fields.nth(0).setInputFiles('demo/shop/orders.csv');
  if (!film) {
    const payouts = readFileSync('demo/shop/payouts.csv', 'utf8');
    const invalid = [
      [payouts.replace('P02,', 'P01,'), 'operation_id Укажите уникальный идентификатор'],
      [payouts.replace('P02,WB-101,', 'P02,WB-999,'), 'order_id Укажите документ из реестра'],
      [
        payouts.replace('P02,WB-101,2026-12-10,', 'P02,WB-101,2026-12-32,'),
        'paid_on Нужна дата внутри периода',
      ],
    ];
    for (const [csv, reason] of invalid) {
      await fields.nth(1).setInputFiles({
        name: 'invalid.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv),
      });
      await click('Проверить файлы');
      await page.getByRole('alert').getByText(`invalid.csv · строка 3 · ${reason}`).waitFor();
      assert.equal(await button('Подтвердить импорт').count(), 0);
      if (reason.startsWith('operation_id')) await shot('invalid', page.locator('form'));
    }
    await nav('Сверки');
    await checkTotals(shop);
    assert.deepEqual(await versions(), originalVersions);
    await nav('Импорт');
    await fields.nth(0).setInputFiles('demo/shop/orders.csv');
    const [header, ...rows] = payouts.trimEnd().split(/\r?\n/);
    await fields.nth(1).setInputFiles({
      name: 'reordered.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from([header, ...rows.reverse()].join('\n')),
    });
    await click('Проверить файлы');
    await text('Эти данные уже загружены. Откроется существующая версия.').waitFor();
    await click('Открыть');
    await checkTotals(shop);
    assert.deepEqual(await versions(), originalVersions);
    await nav('Импорт');
    await fields.nth(0).setInputFiles('demo/shop/orders.csv');
    await fields.nth(1).setInputFiles({
      name: 'empty.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(header),
    });
    await click('Проверить файлы');
    const empty = page.getByRole('checkbox', { name: 'Подтверждаю, что выгрузка платежей пуста' });
    await empty.waitFor();
    assert.equal(await button('Подтвердить импорт').isEnabled(), false);
    await empty.check();
    assert.equal(await button('Подтвердить импорт').isEnabled(), true);
    await click('Отмена');
    assert.equal(await fields.nth(0).evaluate((el) => el.files[0]?.name), 'orders.csv');
    assert.ok(await button('Проверить файлы').evaluate((el) => el.matches(':focus')));
  }
  await fields.nth(1).setInputFiles('demo/shop/payouts.csv');
  await hold(2);
  await click('Проверить файлы');
  await text('Проверка данных').waitFor();
  await text('Документов: 5').waitFor();
  if (!film) {
    await page.setViewportSize({ width: 320, height: 640 });
    const totals = page.locator('section.block .fields');
    assert.equal(
      await totals.evaluate(
        (el) => globalThis.getComputedStyle(el).gridTemplateColumns.split(' ').length,
      ),
      2,
    );
    assert.equal(await page.locator('table').count(), 2);
    for (const table of await page.locator('table').all()) {
      assert.ok(
        await table.evaluate(
          (el) =>
            el.parentElement.tabIndex === 0 &&
            el.parentElement.scrollWidth <= el.parentElement.clientWidth,
        ),
      );
      assert.ok(
        await table
          .locator('td')
          .first()
          .evaluate((el) => globalThis.getComputedStyle(el).display === 'flex'),
      );
    }
    await page.setViewportSize(viewport);
  }
  if (capture) {
    await page.setViewportSize({ width: 390, height: 1560 });
    await page.evaluate(() => globalThis.scrollTo(0, 0));
    await shot('preview-mobile');
    await page.setViewportSize({ width: 1440, height: 1220 });
    await page.evaluate(() => globalThis.scrollTo(0, 0));
    await shot('preview');
    await page.setViewportSize(viewport);
  }
  await hold(3);
  await click('Открыть');
  await click('Расхождения');
  await hold(3);
  assert.deepEqual(await documents(), ['WB-103', 'WB-102', 'WB-104']);
  await click('Объяснить итог');
  await click('Из чего сложилась разница?');
  await page.locator('dialog').getByText('WB-102', { exact: true }).waitFor();
  if (capture) await dialog().getByText('Ответ не помог', { exact: true }).click();
  await panelShot('assistant', 785);
  await hold(5);
  await page.locator('dialog').getByText('WB-102', { exact: true }).click();
  await dialog().getByText(paymentSource, { exact: true }).waitFor();
  await hold(3);
  await click('Что написать исполнителю?');
  await hold(2);
  await click('Вставить в задачу');
  const draft = await page.locator('textarea').inputValue();
  const draftLink = draft.split('\n').at(-1);
  assert.match(draft, /^Финансы · WB-102/);
  assert.doesNotMatch(draft, /\.\. SHORT/);
  assert.ok(draftLink?.startsWith(base + '/#/case/') && draftLink !== base + '/#/case/');
  assert.ok(
    await page.locator('textarea').evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return el.matches(':focus') && rect.top > 0 && rect.bottom <= globalThis.innerHeight;
    }),
  );
  await panelShot('task', 785);
  await hold(3);
  await click('Назначить отдел');
  await text('Назначен отдел').waitFor();
  await hold(1);
  await close();
  await nav('Уведомления');
  const latestNotice = page.getByRole('link', { name: /^Событие/ }).first();
  await latestNotice.locator('..').getByText('Доставлено').waitFor({ timeout: 9500 });
  await shot('notices', page.locator('main.content'));
  await hold(1);
  if (!film) {
    const ticketLink = await latestNotice.getAttribute('href');
    assert.ok(ticketLink);
    assert.equal(draftLink, base + '/' + ticketLink);
    await click('Тёмная тема');
    await logout();
    await selectedTheme('Тёмная тема');
    await click('Светлая тема');
    await login('operations1');
    assert.equal(await page.getByRole('link', { name: 'Импорт', exact: true }).count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Уведомления', exact: true }).count(), 0);
    await button('WB-103').waitFor();
    assert.deepEqual(await documents(), ['WB-103']);
    await page.goto(base + ticketLink);
    await page
      .getByRole('alert')
      .filter({ hasText: /Данные недоступны/ })
      .waitFor();
    assert.equal(await page.getByRole('dialog', { name: 'WB-102' }).count(), 0);
  }
  await logout();
  await login('finance1');
  await hold(1);
  await button('WB-102').waitFor();
  assert.deepEqual(await documents(), ['WB-102', 'WB-104']);
  assert.equal(await page.locator('[data-kind="expected"]').count(), 0);
  await click('WB-102');
  await click('Взять в работу');
  await button('Передать на проверку').waitFor();
  assert.equal(await button('Передать на проверку').isEnabled(), false);
  await page.locator('textarea').fill('Детализация получена. Сумма подтверждена.');
  await panelShot('worker', 676);
  await hold(3);
  await click('Передать на проверку');
  await text('Передана на проверку').waitFor();
  await hold(1);
  await close();
  await logout();
  await login('director');
  await click('WB-102');
  await button('Вернуть').waitFor();
  assert.equal(await button('Вернуть').isEnabled(), false);
  assert.equal(await button('Закрыть задачу').isEnabled(), false);
  await page.locator('textarea').fill('Проверка завершена. Ожидается обновлённая выгрузка.');
  await panelShot('review', 676);
  await hold(2);
  await click('Закрыть задачу');
  await text('Задача закрыта').waitFor();
  await hold(2);
  await close();
  await logout();
  await login('accountant');
  await nav('Импорт');
  await click('После исправления');
  await hold(3);
  await click('Подтвердить импорт');
  await page.locator('tbody').getByText('Устранено новой выгрузкой', { exact: true }).waitFor();
  await checkTotals({
    expected: '120 000 ₽',
    paid: '110 000 ₽',
    difference: '-10 000 ₽',
    count: '2',
  });
  await hold(2);
  await shot('corrected');
  await click('WB-102');
  await page.locator('dialog').getByText('Задача закрыта', { exact: true }).waitFor();
  if (capture) await panelShot('resolved', await dialog().evaluate((el) => el.scrollHeight));
  await hold(3);
  await close();
  const select = runSelect();
  const values = await versions();
  if (!film) {
    const archived = values.findIndex((name) => name.includes('Магазин') && name.includes('Архив'));
    await select.selectOption({ index: archived });
    await text('Архивная версия доступна только для чтения.').waitFor();
    await checkTotals(shop);
    await click('WB-102');
    await dialog().getByText(paymentSource, { exact: true }).waitFor();
    assert.equal(await dialog().getByRole('button', { name: 'Назначить отдел' }).count(), 0);
    await close();
  }
  await select.selectOption({ index: values.findIndex((v) => v.includes('Студия')) });
  await button('INV-2').waitFor();
  await checkTotals({ expected: '30 000 ₽', paid: '27 000 ₽', difference: '-3 000 ₽', count: '1' });
  await click('Расхождения');
  assert.deepEqual(await documents(), ['INV-2']);
  await shot('studio');
  await hold(3);
  await nav('База знаний');
  if (capture) {
    await page.getByRole('heading', { name: 'Факт выше ожидания', exact: true }).waitFor();
    await shot('guides', page.locator('main.content'));
  }
  await page.getByPlaceholder('Поиск по названию и тексту').fill('поступления');
  await page.getByRole('heading', { name: 'Факт выше ожидания', exact: true }).waitFor();
  assert.equal(await page.locator('.block').count(), 1);
  await hold(2);
  assert.deepEqual(errors, []);
  console.log(
    'PASS browser: themes, CSV validation, deduplication, totals, filters, profiles, mobile, assistant, permissions, actions, versions, delivery, guides',
  );
} catch (err) {
  console.error('Browser state:', (await page.locator('body').innerText()).slice(-900), errors);
  throw err;
} finally {
  const video = page.video();
  await page.context().close();
  if (video) await video.saveAs(resolve('node_modules/.cache/opsdesk-demo.webm'));
  await browser.close();
}
