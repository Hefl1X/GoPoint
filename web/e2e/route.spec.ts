// Главный путь: открыл сайт, поставил А и Б, увидел время и шаги. Плюс состояния маршрута.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockServer, useAnyTransport } from './fixtures';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function noAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG)
    .exclude('.maplibregl-canvas-container')
    .analyze();
  expect(results.violations).toEqual([]);
}

async function choose(page: Page, field: 'Откуда' | 'Куда', query: string, option: RegExp) {
  await page.getByRole('button', { name: field, exact: true }).click();
  await page.getByRole('searchbox').pressSequentially(query, { delay: 30 });
  await page.getByRole('button', { name: option }).click();
}

async function setPoints(page: Page) {
  await page.goto('/');
  await choose(page, 'Откуда', 'аура', /Аура/);
  await choose(page, 'Куда', 'красный', /Красный проспект/);
}

test('открыл сайт, поставил А и Б, увидел время и шаги', async ({ page }) => {
  await mockServer(page);
  await useAnyTransport(page);
  await setPoints(page);
  const route = page.getByRole('region', { name: 'Маршрут', exact: true });
  await expect(route.getByRole('heading', { name: /^Автобус 3 · (9|10) мин$/ })).toBeVisible();
  await expect(route.getByText(/^Приедете в \d\d:\d\d · 26 минут в пути/)).toBeVisible();
  await expect(route.getByText('Любой транспорт: часть рейсов не низкопольная')).toBeVisible();
  await expect(route.getByRole('img', { name: /^Шкала времени/ })).toBeVisible();
  await expect(route.getByRole('listitem')).toHaveCount(3);
  await expect(route.getByText(/Время ориентировочное/)).toBeAttached();
  // Нет слов про способ отслеживания и время обновления.
  const text = (await page.locator('body').innerText()).toLowerCase();
  for (const word of ['gps', 'обновлено', 'по плану', 'по расписанию']) {
    expect(text).not.toContain(word);
  }
  // Цели нажатия от 44 px. Ручка панели ниже (34 px), но во всю ширину экрана.
  const sizes = await page
    .locator('button:visible:not(.sheet__grip)')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await noAxeViolations(page);
});

test('фильтр по умолчанию применяется и при построении поездки', async ({ page }) => {
  await mockServer(page);
  await page.goto('/#/settings');
  const toggle = page.getByRole('switch', { name: 'Низкопольный транспорт' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('link', { name: 'Карта' }).click();
  await choose(page, 'Откуда', 'аура', /Аура/);
  await choose(page, 'Куда', 'красный', /Красный проспект/);
  const route = page.getByRole('region', { name: 'Маршрут', exact: true });
  await expect(route.getByText('Построен только по низкопольным рейсам')).toBeVisible();
  await expect(route.getByRole('listitem').nth(1)).toContainText('низкий пол');
  await noAxeViolations(page);
});

test('транспорта нет: серый блок, без пешего маршрута', async ({ page }) => {
  await mockServer(page, { noTransit: true });
  await setPoints(page);
  await expect(page.getByText('Низкопольный рейс не подтверждён')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Обновить' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Выбрать другие точки' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Маршрут', exact: true })).toHaveCount(0);
  await noAxeViolations(page);
});

test('общий рейс виден без отключения фильтра низкого пола', async ({ page }) => {
  await mockServer(page, { noLowFloor: true, scheduledOnly: true });
  await setPoints(page);
  await expect(
    page.getByText(/Ближайшая посадка.*Автобус 3.*Университет.*по расписанию/),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Маршрут', exact: true })).toHaveCount(0);
  await noAxeViolations(page);
  await page.getByRole('button', { name: 'Показать любой транспорт' }).click();
  await expect(page.getByRole('region', { name: 'Маршрут', exact: true })).toBeVisible();
});

test('медленный расчёт: «Ищем маршрут…», потом маршрут', async ({ page }) => {
  await mockServer(page, { routeDelayMs: 1500 });
  await setPoints(page);
  await expect(page.getByText('Ищем маршрут…')).toBeVisible();
  await noAxeViolations(page);
  await expect(page.getByRole('heading', { name: /^Автобус 3 · / })).toBeVisible();
});

test('посадка недоступна: маршрут меняется после явного пересчёта', async ({ page }) => {
  await mockServer(page, { routeChanged: true });
  await setPoints(page);
  await expect(page.getByText('Маршрут изменился')).toBeVisible();
  await expect(page.getByText('Одна из посадок или пересадок больше недоступна.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Автобус 3 · / })).toBeVisible();
  await noAxeViolations(page);
  await page.getByRole('button', { name: 'Найти заново' }).click();
  const options = page.getByRole('group', { name: 'Варианты маршрута' });
  await expect(options).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Автобус 36 · / })).toHaveCount(0);
  await options.getByRole('button', { name: /Быстрее всего/ }).click();
  await expect(page.getByRole('heading', { name: /^Автобус 36 · / })).toBeVisible();
  await expect(page.getByText('Маршрут изменился')).toHaveCount(0);
});

test('плановый рейс без машины проверяется, резервный список доступен с клавиатуры', async ({
  page,
}) => {
  await mockServer(page, { scheduledOnly: true, failLive: true, mapDown: true });
  const checked = page.waitForRequest('**/api/v1/route/check');
  await setPoints(page);
  const route = page.getByRole('region', { name: 'Маршрут', exact: true });
  await expect(route.getByRole('heading', { name: /^Автобус 3 · / })).toBeVisible();
  await expect(route.getByText(/остановках от вас/)).toHaveCount(0);
  await expect(page.getByTestId('map-list')).toHaveAttribute('tabindex', '0');
  const body: unknown = (await checked).postDataJSON();
  expect(body).toMatchObject({
    graphVersion: 'fixture-graph',
    rides: [{ tripId: 'bus-3-plan', boardSequence: 1, alightSequence: 8 }],
  });
  await noAxeViolations(page);
});

test('точки рядом: карточки «транспорт» и «Пешком», выбирает человек', async ({ page }) => {
  await mockServer(page, { walkOption: true });
  await setPoints(page);
  const group = page.getByRole('group', { name: 'Варианты маршрута' });
  await expect(group.getByRole('button')).toHaveCount(2);
  const walk = group.getByRole('button', { name: /Пешком/ });
  await expect(walk).toContainText('5 мин · ≈ 210 м');
  await expect(page.getByRole('heading', { name: /^Автобус 3/ })).toBeVisible();
  await walk.click();
  await expect(page.getByRole('heading', { name: 'Пешком · 5 мин' })).toBeVisible();
  await expect(walk).toHaveAttribute('aria-pressed', 'true');
  const box = await walk.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await noAxeViolations(page);
});
