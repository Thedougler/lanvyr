// Turning on Wake-on-LAN, and waking a device from its page and from the list, with a made-up product API.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const server = '/devices/3c%3A2a%3Af4%3A10%3A9b%3Aea';
const nas = '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae9';
let run = 0;
/** The made-up router remembers what a page did by its address, so each test has its own. */
async function open(page: Page, scenario: string, route = server) {
	await page.addInitScript(() => sessionStorage.setItem('lanvyr-session', 'c'.repeat(32)));
	await page.goto(`/?scenario=${scenario}&run=${test.info().testId}-${run++}#${route}`);
}

const section = (page: Page) => page.getByRole('region', { name: 'Wake-on-LAN' });
const button = (page: Page, name: string) =>
	section(page).getByRole('button', { name, exact: true });
const fits = async (page: Page) => {
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
	).toBeLessThanOrEqual(0);
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
		.analyze();
	expect(violations.map(({ id }) => id)).toEqual([]);
};

test('one press turns it on, and the page stays usable meanwhile', async ({ page }) => {
	await open(page, 'asleep');
	await expect(page.getByRole('heading', { level: 1, name: 'Server' })).toBeVisible();
	await button(page, 'Turn on Wake-on-LAN').press('Enter');
	await expect(section(page).getByRole('status')).toHaveText('Checking the router');
	await expect(section(page).getByRole('status')).toHaveText('Installing Wake-on-LAN');
	// The keyboard is still where it was.
	await expect(button(page, 'Wake')).toBeFocused();

	// It asks first, because it's for the whole router.
	await button(page, 'Turn off Wake-on-LAN for every device').press('Enter');
	await expect(button(page, 'Keep it on')).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(button(page, 'Turn off Wake-on-LAN for every device')).toBeFocused();
	await button(page, 'Turn off Wake-on-LAN for every device').press('Enter');
	await button(page, 'Turn off').press('Enter');
	await expect(section(page).getByRole('status')).toHaveText('Turning off Wake-on-LAN');
	await expect(button(page, 'Turn on Wake-on-LAN')).toBeFocused();
});

test('it says at once that it reacted, before the router answers', async ({ page }) => {
	await open(page, 'asleep');
	let answer = () => {};
	const asked = new Promise<void>((resolve) => (answer = resolve));
	await page.route('**/ubus', async (route) => {
		if (/turn_on/.test(route.request().postData() ?? '')) await asked;
		await route.continue();
	});
	await button(page, 'Turn on Wake-on-LAN').click();
	await expect(section(page).getByRole('status')).toHaveText('Checking the router', {
		timeout: 100
	});
	answer();
	await expect(button(page, 'Wake')).toBeVisible();
});

test('a device that is off is woken from its page, which says when it is back', async ({
	page
}) => {
	await open(page, 'wakes');
	await expect(page.getByText('Not connected').last()).toBeVisible();
	await button(page, 'Wake').press('Enter');
	await expect(section(page).getByRole('status')).toContainText('Waking it');
	await expect(section(page).getByRole('status')).toHaveText('Back after 3 seconds');
	await expect(page.getByRole('list', { name: 'How it reaches the internet' })).toBeVisible();
	await expect(button(page, 'Wake')).toBeFocused();
});

test('after 2 minutes without the device, the page says what to check on it', async ({ page }) => {
	await open(page, 'stays-off');
	await button(page, 'Wake').click();
	await expect(section(page)).toContainText('No answer after 2 minutes');
	await expect(section(page).getByRole('listitem')).toHaveCount(3);
	await expect(section(page)).toContainText('BIOS or UEFI');
	await fits(page);
	await button(page, 'Wake again').click();
	await expect(section(page).getByRole('status')).toContainText('Waking it');
});

test('the list has the devices that are off, last, and wakes them', async ({ page }) => {
	await open(page, 'wakes', '/devices');
	const rows = page.getByRole('table').getByRole('row');
	await expect(rows.nth(-2)).toContainText('Server');
	await expect(rows.last()).toContainText('Unnamed device');
	await fits(page);
	await page.getByLabel('Find a device').fill('server');
	await expect(page.getByRole('table').getByRole('link')).toHaveText(['Server']);
	await page.getByRole('button', { name: 'Wake Server' }).press('Enter');
	await expect(page.getByRole('button', { name: 'Waking Server' })).toBeFocused();
	// The button is not a part of the link to the device.
	await expect(page).toHaveURL(/#\/devices$/);
	await expect(page.getByRole('status').filter({ hasText: 'Server is back' })).toBeAttached();
	await expect(rows.last()).toContainText('Gbit/s');
	// The button is gone, and the keyboard continues at the same device.
	await expect(page.getByRole('link', { name: 'Server' })).toBeFocused();
});

test('the list has room for its button beside an open device', async ({ page }) => {
	test.skip(test.info().project.name === 'phone', 'A phone shows one of the two.');
	await page.setViewportSize({ width: 1024, height: 800 });
	await open(page, 'wakes', nas);
	await page.getByRole('button', { name: 'Wake Server' }).click();
	await expect(page.getByRole('button', { name: 'Waking Server' })).toBeVisible();
	// Its longest text beside the button.
	await open(page, 'stays-off', nas);
	await page.getByRole('button', { name: 'Wake Server' }).click();
	await expect(page.getByRole('row', { name: /Server/ }).getByText('No answer')).toBeVisible();
	await page.getByRole('button', { name: 'Wake Server' }).click();
	await fits(page);
});

test('a refusal stands only on the page where somebody asked', async ({ page }) => {
	await open(page, 'refused-conflict');
	await button(page, 'Turn on Wake-on-LAN').click();
	await expect(section(page)).toContainText('can’t be installed next to');
	const go = async (name: string) => {
		await page.getByRole('link', { name: 'Devices', exact: true }).click();
		await page.getByRole('link', { name, exact: true }).click();
	};
	await go('NAS');
	await expect(page.getByRole('heading', { level: 1, name: 'NAS' })).toBeVisible();
	await expect(button(page, 'Turn on Wake-on-LAN')).toBeVisible();
	await expect(section(page)).not.toContainText('can’t be installed');
	await go('Server');
	await expect(section(page)).toContainText('can’t be installed next to');

	// The page doesn't forget it when it reloads meanwhile.
	await open(page, 'refused-conflict');
	await button(page, 'Turn on Wake-on-LAN').click();
	await expect(section(page).getByRole('status')).toHaveText(/\S/);
	await page.reload();
	await expect(section(page)).toContainText('can’t be installed next to');
});

test('without the internet, it says that turning it on needs it', async ({ page }) => {
	await open(page, 'asleep-outage');
	await expect(section(page)).toContainText(
		'Turning on Wake-on-LAN needs the internet, which is down.'
	);
	await expect(section(page).getByRole('button')).toHaveCount(0);
	// With the package already on the router, it doesn't.
	await open(page, 'asleep-installed');
	await expect(button(page, 'Turn on Wake-on-LAN')).toBeVisible();
});

for (const [reason, says] of [
	['waiting', 'Wake-on-LAN can’t change while a changed setting waits'],
	['busy', 'The router is installing something else.'],
	['offline', 'The router couldn’t download Wake-on-LAN, and nothing changed.'],
	['unavailable', 'The router’s package feeds don’t have Wake-on-LAN.'],
	['conflict', 'Wake-on-LAN can’t be installed next to etherwake-nfqueue.'],
	['flash', /The router has 0\.4\sMB of free storage, and Wake-on-LAN needs 1\sMB\./],
	['failed', 'owned by wake-scripts-1.0-r1']
] as const) {
	test(`refused, ${reason}: says why, what to do, and offers another try`, async ({ page }) => {
		await open(page, `refused-${reason}`);
		await button(page, 'Turn on Wake-on-LAN').click();
		await expect(section(page).getByRole('alert').filter({ hasText: /\S/ })).toContainText(says);
		await expect(button(page, 'Turn on Wake-on-LAN')).toBeVisible();
		await fits(page);
	});
}

test('a connected device on a cable can be woken too, and one on Wi-Fi can’t', async ({ page }) => {
	await open(page, 'wakes', nas);
	await button(page, 'Wake').click();
	await expect(section(page).getByRole('status')).toHaveText('It was already on');
	await open(page, 'wakes', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae4');
	await expect(page.getByRole('heading', { level: 1, name: 'Work-laptop' })).toBeVisible();
	await expect(section(page)).toHaveCount(0);
});

test('the page says when the router could not send', async ({ page }) => {
	await open(page, 'wakes');
	await page.route('**/ubus', async (route) => {
		if (!/"wake"/.test(route.request().postData() ?? '')) return route.continue();
		await route.fulfill({ json: { jsonrpc: '2.0', id: 1, result: [9] } });
	});
	await button(page, 'Wake').click();
	await expect(section(page).getByRole('alert')).toContainText('couldn’t send');
	// The list says the same, and not that the device stayed silent.
	await page.getByRole('link', { name: 'Devices', exact: true }).click();
	await expect(page.getByRole('row', { name: /Server/ }).getByText('Not sent')).toBeInViewport();
	await expect(
		page.getByRole('status').filter({ hasText: 'The router couldn’t wake Server' })
	).toBeAttached();
	await fits(page);
});
