// Ctrl+K, which finds everything that Lanvyr has.
import { globSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { menuButton, onPhone, sideways } from './pages.ts';

async function open(page: Page, scenario = 'default', route = '/') {
	await page.addInitScript(() => sessionStorage.setItem('lanvyr-session', 'c'.repeat(32)));
	await page.goto(`/?scenario=${scenario}#${route}`);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

const field = (page: Page) => page.getByRole('combobox', { name: 'Search' });
const results = (page: Page) => page.getByRole('listbox', { name: 'Search' }).getByRole('option');

/** Searches from the page that is open. The answers of the router are there once the status counts the results. */
async function search(page: Page, words: string) {
	await page.keyboard.press('Control+k');
	await field(page).fill(words);
	await expect(page.getByRole('dialog').getByRole('status')).toHaveText(/\d+ results?|^Nothing/);
}

/** Searches, and takes the first result. */
async function go(page: Page, words: string) {
	await search(page, words);
	await page.keyboard.press('Enter');
	await expect(field(page)).toHaveCount(0);
}

test('finds a device by its name, address, or MAC address, with Enter alone', async ({ page }) => {
	await open(page);
	for (const words of ['NAS', '192.168.1.10', '3c:2a:f4:10:9b:e9']) {
		await go(page, words);
		await expect(page.getByRole('heading', { name: 'NAS', exact: true })).toBeFocused();
		await page.goBack();
	}
});

test('finds every page, and each page declares itself', async ({ page }) => {
	const root = 'apps/frontend/src/routes';
	const routes = globSync(`${root}/**/+page.svelte`).map(
		(file) => file.slice(root.length).replace(/(\/\[\[.*?\]\])?\/\+page\.svelte$/, '') || '/'
	);
	expect(routes).toContain('/networks');
	await open(page);
	// Without a word, the search shows the pages and the actions.
	await page.keyboard.press('Control+k');
	for (const route of routes)
		await expect(
			results(page)
				.filter({ hasText: 'Page' })
				.and(page.locator(`[href="#${route}"]`))
		).toHaveCount(1);
});

for (const [words, name, value, focused] of [
	// Its name in Lanvyr, the exact term, and its name in UniFi.
	[
		'gives out',
		'Gives out (DHCP), Home Network',
		'192.168.1.100 to 192.168.1.249',
		'First address'
	],
	['dhcp pool home', 'Gives out (DHCP), Home Network', '', 'First address'],
	['dhcp range home', 'Gives out (DHCP), Home Network', '', 'First address'],
	['lease time iot', 'Lease time, IoT', '1 day', 'Lease time'],
	['ssid home', 'Wi-Fi name, Home Network', 'Maple', 'Name'],
	['wifi password things', 'Wi-Fi password, Maple things', 'Not shown', 'Password'],
	['port manager guest', 'Cable ports, Guest', 'None', 'lan1'],
	['last address home', 'Last address, Home Network', '192.168.1.249', 'Last address']
] as const)
	test(`finds the setting “${words}”, and opens it at its field`, async ({ page }) => {
		await open(page);
		await search(page, words);
		await expect(results(page).first()).toContainText(name);
		await expect(results(page).first()).toContainText('Setting');
		await expect(results(page).first()).toContainText(value);
		await page.keyboard.press('Enter');
		await expect(page.getByLabel(focused, { exact: true })).toBeFocused();
		await expect(page.getByLabel(focused, { exact: true })).toBeInViewport();
	});

test('puts the focus on what a page only shows', async ({ page }) => {
	await open(page);
	for (const [words, value] of [
		['vlan guest', '20'],
		['firewall home', /Internet.*IoT/s],
		['gateway ip iot', '192.168.30.1/24']
	] as const) {
		await go(page, words);
		await expect(page.locator('main :focus')).toHaveText(value);
		await expect(page.locator('main :focus')).toBeInViewport();
	}
});

test('says that DHCP isn’t running in place of the range', async ({ page }) => {
	await open(page, 'dhcp-stopped');
	await search(page, 'gives out home');
	await expect(results(page).first()).toContainText('Gives out (DHCP), Home Network');
	await expect(results(page).first()).toContainText('Not running');
	await expect(results(page).first()).not.toContainText('192.168.1.100');
});

test('finds networks and Wi-Fi networks', async ({ page }) => {
	await open(page);
	for (const [words, name] of [
		['guest', 'Guest'],
		['home', 'Home Network']
	] as const) {
		await go(page, words);
		await expect(page.getByRole('heading', { name, exact: true })).toBeFocused();
	}
	await go(page, 'maple guests');
	await expect(page.getByRole('button', { name: 'Change Maple guests' })).toBeFocused();
	for (const words of ['virtual network', 'network', 'vlan']) {
		await search(page, words);
		await expect(results(page).first()).toContainText('Networks');
		await page.keyboard.press('Escape');
	}
});

test('opens the same setting again, also from its own page', async ({ page }) => {
	await open(page, 'default', '/networks');
	const lease = page.getByLabel('Lease time');
	await go(page, 'lease time home');
	await expect(lease).toBeFocused();
	// Escape in the search is about the search, and not about the form behind it.
	await page.keyboard.press('Control+k');
	await page.keyboard.press('Escape');
	await expect(field(page)).toHaveCount(0);
	await expect(lease).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(lease).toHaveCount(0);
	await go(page, 'lease time home');
	await expect(lease).toBeFocused();
	await go(page, 'last address home');
	await expect(page.getByLabel('Last address')).toBeFocused();
	// The Wi-Fi itself leads to what is there now, and never to Apply.
	await go(page, 'wifi name guest');
	await go(page, 'maple guests');
	await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
});

test('has its answers before it opens for the first time', async ({ page }) => {
	const answered = page.waitForResponse((response) =>
		/"networks"/.test(response.request().postData() ?? '')
	);
	await open(page);
	await (await answered).finished();
	await page.route('**/ubus', () => undefined);
	await search(page, 'dhcp pool home');
	await expect(results(page).first()).toContainText('Gives out (DHCP), Home Network');
	await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('tells apart what has the same name', async ({ page }) => {
	await page.route('**/ubus', async (route) => {
		const asked = route.request().postData() ?? '';
		if (!/"networks"|"clients"/.test(asked)) return route.continue();
		const response = await route.fetch();
		const json = (await response.json()) as {
			result: [
				number,
				{ networks?: { wifi: object[] }[]; clients?: { name: string | null; address: null }[] }
			];
		};
		const { networks, clients } = json.result[1];
		// One access point can serve two networks, and a name can be nothing but signs.
		if (networks) networks[1]!.wifi = networks[0]!.wifi = [{ ...networks[0]!.wifi[0], ssid: '()' }];
		for (const client of clients?.slice(0, 2) ?? []) client.name = client.address = null;
		await route.fulfill({ response, json });
	});
	await open(page);
	await search(page, '()');
	await expect(results(page).nth(0)).toContainText('Home Network');
	await expect(results(page).nth(1)).toContainText('Guest');
	await results(page).nth(1).click();
	await expect(
		page.getByRole('region', { name: 'Guest' }).getByRole('button', { name: 'Change ()' })
	).toBeFocused();
	await go(page, 'wifi name guest');
	await expect(page.getByLabel('Name', { exact: true })).toHaveCount(1);
	await search(page, 'unnamed device');
	await expect(results(page).nth(0)).toContainText('3c:2a:f4:10:9b:e2');
	await expect(results(page).nth(1)).toContainText('3c:2a:f4:10:9b:e3');
	await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('says when there are more results than it shows', async ({ page }) => {
	await open(page, 'many');
	await search(page, 'device');
	await expect(results(page)).toHaveCount(20);
	// The page, 500 devices, and Wake-on-LAN, which turns on a device.
	await expect(page.getByRole('dialog')).toContainText('The first 20 of 502 results');
});

test('keeps the chosen result when the router’s answer moves it', async ({ page }) => {
	let more = false;
	await page.route('**/ubus', async (route) => {
		if (!route.request().postData()?.includes('"clients"')) return route.continue();
		const response = await route.fetch();
		const json = (await response.json()) as { result: [number, { clients: object[] }] };
		const { clients } = json.result[1];
		if (more) clients.push({ ...clients[0], mac: '02:00:00:00:00:01', name: 'A-laptop' });
		await route.fulfill({ response, json });
	});
	await open(page);
	await search(page, 'laptop');
	await page.keyboard.press('ArrowDown');
	const current = results(page).and(page.locator('[aria-selected=true]'));
	await expect(current).toContainText('Work-laptop');
	more = true;
	// The page asks every 5 seconds, which is as long as an assertion waits by itself.
	await expect(results(page).first()).toContainText('A-laptop', { timeout: 8000 });
	await expect(current).toContainText('Work-laptop');
	await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('has the whole screen on a phone, also when it lies on its side', async ({ page }) => {
	test.skip(!onPhone(), 'A desktop has room beside it.');
	await open(page);
	await page.setViewportSize({ width: 844, height: 390 });
	await page.keyboard.press('Control+k');
	expect(await page.getByRole('dialog').boundingBox()).toEqual({
		x: 0,
		y: 0,
		width: 844,
		height: 390
	});
});

test('finds Wake-on-LAN, and the devices that it can wake', async ({ page }) => {
	await open(page, 'wakes');
	await go(page, 'wake server');
	await expect(page.getByRole('heading', { name: 'Server', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Wake', exact: true })).toBeFocused();
	await open(page, 'asleep');
	await search(page, 'wol');
	await expect(results(page).first()).toContainText(/Wake-on-LAN\s+Off/);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Turn on Wake-on-LAN' })).toBeFocused();
});

test('finds how to turn Wake-on-LAN off, and leaves its question open', async ({ page }) => {
	await open(page, 'wakes');
	await go(page, 'turn off wake-on-lan');
	await expect(page.getByRole('button', { name: 'Turn off Wake-on-LAN' })).toBeFocused();
	await page.keyboard.press('Enter');
	const keep = page.getByRole('button', { name: 'Keep it on' });
	await expect(keep).toBeFocused();
	await page.keyboard.press('Control+k');
	await page.keyboard.press('Escape');
	await expect(field(page)).toHaveCount(0);
	await expect(keep).toBeFocused();
});

test('signs out', async ({ page }) => {
	await open(page);
	await search(page, 'log out');
	await expect(results(page).first()).toContainText(/Sign out\s+Action/);
	await page.keyboard.press('Enter');
	await expect(page.getByLabel('Router password')).toBeVisible();
});

test('says when nothing is found, and offers LuCI', async ({ page }) => {
	await open(page);
	await search(page, 'mdns repeater');
	await expect(results(page)).toHaveCount(0);
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('Nothing in Lanvyr matches “mdns repeater”');
	await expect(dialog.getByRole('link', { name: 'Open LuCI' })).toHaveAttribute(
		'href',
		'/cgi-bin/luci/'
	);
	// Enter has nothing to open.
	await page.keyboard.press('Enter');
	await expect(field(page)).toBeFocused();
	await expect(page).toHaveURL(/#\/$/);
});

test('says that results are missing when the router doesn’t answer', async ({ page }) => {
	await open(page, 'unreachable');
	await page.keyboard.press('Control+k');
	await field(page).fill('nas');
	await expect(page.getByRole('dialog')).toContainText(
		'Some results are missing. Your router doesn’t answer. Check that this device'
	);
	await expect(page.getByRole('dialog')).not.toContainText('Nothing in Lanvyr');
	await field(page).fill('networks');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/#\/networks$/);
});

test('is walked through with the arrow keys, and closes back to where it was', async ({ page }) => {
	await open(page, 'default', '/devices');
	const device = page.getByRole('list', { name: 'Devices', exact: true }).getByRole('link').first();
	await device.focus();
	await search(page, 'laptop');
	const current = results(page).and(page.locator('[aria-selected=true]'));
	await expect(current).toContainText('Old-laptop');
	await page.keyboard.press('ArrowDown');
	await expect(current).toContainText('Work-laptop');
	await page.keyboard.press('ArrowDown');
	await expect(current).toContainText('Old-laptop');
	await page.keyboard.press('ArrowUp');
	await expect(current).toContainText('Work-laptop');
	const id = await current.getAttribute('id');
	await expect(field(page)).toHaveAttribute('aria-activedescendant', id!);
	await page.keyboard.press('Escape');
	await expect(device).toBeFocused();
});

test('opens again right after it closed', async ({ page }) => {
	await open(page);
	await search(page, 'nas');
	// The browser says a moment later that a dialog closed, so both keys can come before that.
	await page.evaluate(async () => {
		const dialog = document.querySelector('dialog')!;
		const { promise: closed, resolve } = Promise.withResolvers<Event>();
		dialog.addEventListener('close', resolve);
		dialog.close();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
		await closed;
	});
	await expect(field(page)).toBeFocused();
	await expect(field(page)).toHaveValue('');
});

test('opens from a button that stays visible, also while the navigation is open', async ({
	page
}) => {
	await open(page, 'default', '/networks');
	const button = page.getByRole('button', { name: 'Search' });
	await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
	await expect(button).toBeInViewport({ ratio: 1 });
	const { width, height } = (await button.boundingBox())!;
	expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
	if (onPhone()) await menuButton(page).click();
	await button.click();
	await field(page).fill('lease iot');
	await results(page).first().click();
	await expect(page.getByLabel('Lease time')).toBeFocused();
	await page.keyboard.press('Control+k');
	await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
	await expect(field(page)).toHaveCount(0);
});

test('stays closed while a change waits for its confirmation', async ({ page }) => {
	await open(page, `default&run=${test.info().testId}`, '/networks');
	await go(page, 'lease time home');
	await page.getByLabel('Lease time').selectOption('1 hour');
	await page.getByRole('button', { name: 'Apply' }).click();
	await expect(page.getByRole('dialog')).toContainText('Changing Home Network');
	await page.keyboard.press('Control+k');
	await expect(field(page)).toHaveCount(0);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page).toHaveURL(/networks/);
});

// The limit is an acceptance criterion of #41. A key took at most 14 ms in the workspace on 2026-12-30.
test('shows the results within 50 ms for each key, with 500 entries', async ({ page }) => {
	await open(page, 'many', '/devices');
	await search(page, '');
	const times = await field(page).evaluate(async (input: HTMLInputElement) => {
		const times: number[] = [];
		for (const words of [
			'd',
			'de',
			'dev',
			'device',
			'device-4',
			'device-49',
			'device-499',
			'1',
			''
		]) {
			const start = performance.now();
			input.value = words;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			// Svelte changes the page in a microtask, and reading a size makes the browser lay it out.
			await Promise.resolve();
			await Promise.resolve();
			void document.querySelector('dialog')!.offsetHeight;
			times.push(performance.now() - start);
			if (words && !document.querySelector('[role=option]'))
				throw new Error(`Nothing for ${words}`);
		}
		return times;
	});
	expect(Math.max(...times)).toBeLessThan(50);
	await field(page).fill('device-499');
	await expect(results(page)).toHaveCount(1);
});

for (const colorScheme of ['light', 'dark'] as const)
	test(`is accessible and fits, ${colorScheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme });
		await open(page, 'long');
		for (const words of ['', 'a', 'xyzzy']) {
			await search(page, words);
			const { violations } = await new AxeBuilder({ page }).analyze();
			expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
			expect(await sideways(page)).toBe(0);
			await page.keyboard.press('Escape');
		}
	});
