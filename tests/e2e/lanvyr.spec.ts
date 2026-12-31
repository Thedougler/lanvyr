import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { password, scenarios } from '../../apps/frontend/dev/product-api.ts';
import { askAgain, deviceRow, devices, menuButton, onPhone, sideways, visit } from './pages.ts';

// A page that throws, or loads what its own security policy blocks, fails its test, also when the test looks at something
// else.
const test = base.extend({
	page: async ({ page }, use) => {
		// Lanvyr names the day of anything before midnight, so each test starts at noon of the same day.
		// Context7: /microsoft/playwright, "clock install time"
		await page.clock.install({ time: new Date('2026-12-25T12:00:00+01:00') });
		const errors: Error[] = [];
		page.on('pageerror', (error) => errors.push(error));
		page.on('console', (message) => {
			if (message.text().includes('Content Security Policy'))
				errors.push(new Error(message.text()));
		});
		await use(page);
		expect(errors).toEqual([]);
	}
});

const open = (page: Page, scenario: string, route = '/') =>
	page.goto(`/?scenario=${scenario}#${route}`);

async function signedIn(page: Page, scenario: string, route = '/') {
	await page.addInitScript(() => sessionStorage.setItem('lanvyr-session', 'c'.repeat(32)));
	await open(page, scenario, route);
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const parts = (page: Page) => page.getByRole('list', { name: 'Part of your network' });
const row = (page: Page, name: string) => parts(page).locator('> li').filter({ hasText: name });

const network = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const fact = (page: Page, name: string, label: string) =>
	network(page, name)
		.locator('dl > div')
		.filter({ has: page.locator('dt', { hasText: label }) })
		.locator('dd');

const dialog = (page: Page) => page.getByRole('dialog');
const apply = (page: Page) => page.getByRole('button', { name: 'Apply' }).click();
let run = 0;
/** The made-up router remembers a change by the page's address, so each test has its own. */
const openNetworks = (page: Page, scenario = 'default') =>
	signedIn(page, `${scenario}&run=${test.info().testId}-${run++}`, '/networks');
/** The changes that the page sends from now on, and its confirmations. */
function sent(page: Page, setting: string) {
	const calls: unknown[] = [];
	page.on('request', (request) => {
		const { params } = JSON.parse(request.postData() ?? '{}') as { params?: unknown[] };
		if (params?.[2] === setting || params?.[2] === 'confirm') calls.push(params[3]);
	});
	return calls;
}
/** Cuts this device off from the router as soon as the page has sent the change. */
async function cutOffAfter(page: Page, setting: string) {
	let gone = false;
	await page.route('**/ubus', async (route) => {
		if (gone) return route.abort();
		gone = route.request().postData()?.includes(setting) ?? false;
		await route.continue();
	});
}
/** The router's time is up, and this device reaches it again. */
async function rollBack(page: Page) {
	const data = { id: 1, params: ['c'.repeat(32), 'uci', 'rollback', {}] };
	await page.request.post('/ubus', { headers: { referer: page.url() }, data });
	await page.unrouteAll({ behavior: 'ignoreErrors' });
}

test.describe('signing in', () => {
	test('shows only whether the internet works, and lets in the right password', async ({
		page
	}) => {
		await open(page, 'outage');
		await expect(page.getByRole('status')).toContainText(/The internet is down.*Since \d\d:\d\d/s);
		await expect(page.locator('body')).not.toContainText(/provider|203\.0\.113|Printer/);

		await page.getByRole('button', { name: 'Sign in' }).click();
		await expect(page.getByText('Enter the router password.')).toBeVisible();
		const field = page.getByLabel('Router password');
		await field.fill('wrong');
		await field.press('Enter');
		await expect(page.getByText('That password isn’t right. Try again.')).toBeVisible();
		await expect(field).toBeFocused();

		await field.fill(password);
		await field.press('Enter');
		await expect(heading(page)).toHaveText('Your provider isn’t answering');

		await page.reload();
		await expect(heading(page)).toHaveText('Your provider isn’t answering');
		if (onPhone()) await menuButton(page).click();
		await page.getByRole('button', { name: 'Sign out' }).click();
		await expect(field).toBeVisible();
		await page.reload();
		await expect(field).toBeVisible();
	});

	test('sets the first password', async ({ page }) => {
		await open(page, 'first-visit');
		await expect(heading(page)).toHaveText('Choose a password for your router');
		const first = page.getByLabel('New password');
		const second = page.getByLabel('Repeat it');
		const save = page.getByRole('button', { name: 'Save and continue' });

		// 14 characters, one of them outside of UTF-16's basic range.
		await first.fill('fourteen char😀');
		await save.click();
		await expect(page.getByText('1 more character to go.')).toBeVisible();
		await expect(first).toBeFocused();

		await first.fill(password);
		await second.fill('something else entirely');
		await save.click();
		await expect(page.getByText('The two passwords are different.')).toBeVisible();

		await second.fill(password);
		await save.click();
		await expect(heading(page)).toHaveText('Everything works');
	});

	test('says what a reset erases when the password is forgotten', async ({ page }) => {
		await open(page, 'default');
		const warning = page.getByText('everything installed on it, including Lanvyr');
		await expect(warning).toBeHidden();
		await page.getByText('Forgotten the password?').press('Enter');
		await expect(warning).toBeVisible();
	});

	test('says why it is back when the session ended', async ({ page }) => {
		await signedIn(page, 'ended');
		await expect(page.getByText('You were signed out')).toBeVisible();
	});
});

test.describe('the dashboard', () => {
	const verdicts: [string, string, string, string][] = [
		['cable', 'The modem isn’t connected', 'Cable to the modem', 'Not connected'],
		['address', 'Your provider isn’t letting you online', 'Your provider', 'Gives no address'],
		['outage', 'Your provider isn’t answering', 'Your provider', 'No answer'],
		['outside', 'Your provider can’t reach the internet', 'Internet', 'No answer'],
		['dns', 'Website names can’t be looked up', 'Internet', 'Names can’t be looked up'],
		['uplink', 'Your internet connection isn’t set up', 'Cable to the modem', 'Not set up'],
		['unstable', 'Your internet connection is unstable', 'Internet', 'Losing data (packet loss)'],
		['wifi', 'Your Wi-Fi isn’t working', 'Wi-Fi', 'Not working']
	];
	for (const [scenario, verdict, part, state] of verdicts) {
		test(`${scenario}: says what is wrong and what to try, in the row that fails`, async ({
			page
		}) => {
			await signedIn(page, scenario);
			await expect(heading(page)).toHaveText(verdict);
			const failing = row(page, part).filter({ has: page.getByRole('list') });
			await expect(failing).toContainText(state);
			await expect(parts(page).getByRole('list')).toHaveCount(1);
		});
	}

	test('keeps the order of the network, and stops at the failing step', async ({ page }) => {
		await signedIn(page, 'outage');
		const rows = parts(page).locator('> li');
		await expect(rows).toContainText([
			/Internet.*Can’t be checked/s,
			/Your provider/,
			/Cable to the modem.*1\sGbit\/s/s,
			/Your router.*Up 41 days/s,
			/Wi-Fi.*6 devices/s,
			/Wired.*2 devices/s
		]);
	});

	test('copies the details for the provider', async ({ page }) => {
		// What a browser offers on a router's address, which is HTTP.
		await page.addInitScript(() => {
			Object.defineProperty(window, 'isSecureContext', { value: false });
			document.addEventListener('copy', () => {
				document.title = (document.activeElement as HTMLTextAreaElement).value;
			});
		});
		await signedIn(page, 'outage');
		await page.getByRole('button', { name: 'Copy details' }).click();
		await expect(page.getByText('Copied')).toBeVisible();
		expect(await page.title()).toMatch(
			/^No answer since: \w+, \d\d:\d\d Gateway: 203\.0\.113\.1 Your address: 203\.0\.113\.84 Modem cable: 1\sGbit\/s$/
		);
	});

	test('tells what happened, with close incidents as one', async ({ page }) => {
		await signedIn(page, 'restarted');
		await expect(heading(page)).toHaveText('Everything works');
		const events = page.getByRole('list', { name: 'What happened' }).getByRole('listitem');
		await expect(events).toHaveText([
			/The router was too busy to check.*5 min/s,
			/Your provider didn’t answer, 2 times.*10 min/s
		]);
	});

	test('names the cause of an incident, not only its part', async ({ page }) => {
		await signedIn(page, 'both');
		await expect(page.getByText('The internet connection wasn’t set up')).toBeVisible();
		await expect(page.getByText('The modem was disconnected')).toHaveCount(0);
	});

	test('claims nothing about the time before it started', async ({ page }) => {
		await signedIn(page, 'restarted');
		await expect(page.getByRole('img', { name: /Checked since \d\d:\d\d$/ })).toBeVisible();
	});

	test('shows how the network was at the moment under the pointer', async ({ page }) => {
		await signedIn(page, 'default');
		const day = page.getByRole('img', { name: /Not working from/ });
		const { x, y, width } = (await day.boundingBox())!;
		// In the made-up data, the outage began 21 hours ago and lasted 17 minutes.
		const middle = (3 + 8.5 / 60) / 24;
		await page.mouse.move(x + width * middle, y + 10);
		await expect(row(page, 'Internet')).toContainText('Can’t be checked');
		await expect(row(page, 'Your provider')).toContainText('Not working');
		await expect(row(page, 'Your router')).toContainText('Works');

		await page.mouse.move(x + width / 2, y + 10);
		await expect(row(page, 'Your provider')).toContainText('Works');

		await page.mouse.move(x + width / 2, 0);
		await expect(row(page, 'Your provider')).toContainText('6 ms');
	});

	test('keeps showing an incident that was chosen, until Escape', async ({ page }) => {
		// On a router, everything is 5 seconds older in the next answer. The made-up one always answers the same.
		type Answer = { result: [number, { parts: { history: { age: number }[] }[] }] };
		let older = 0;
		await page.route('**/ubus', async (route) => {
			if (!route.request().postData()?.includes('"health"')) return route.continue();
			const response = await route.fetch();
			const json = (await response.json()) as Answer;
			for (const { history } of json.result[1].parts)
				for (const entry of history) entry.age += older;
			older += 5;
			await route.fulfill({ response, json });
		});
		await signedIn(page, 'default');
		const incident = page.getByRole('button', { name: 'Your provider didn’t answer' });
		await incident.press('Enter');
		await expect(row(page, 'Your provider')).toContainText('Not working');
		// The page has shown the first of the two answers once it asks for the second.
		for (let round = 0; round < 2; round++) {
			const answer = page.waitForResponse((response) =>
				/health/.test(response.request().postData() ?? '')
			);
			await askAgain(page);
			await (await answer).finished();
		}
		expect(older).toBeGreaterThan(5);
		await expect(incident).toHaveAttribute('aria-pressed', 'true');
		await expect(incident).toBeFocused();

		await page.keyboard.press('Escape');
		await expect(incident).toHaveAttribute('aria-pressed', 'false');
		await expect(row(page, 'Your provider')).toContainText('6 ms');
		await page.unrouteAll({ behavior: 'ignoreErrors' });
	});

	test('shows a failure, not a pause in it, for an incident with several', async ({ page }) => {
		await signedIn(page, 'restarted');
		await page.getByRole('button', { name: 'Your provider didn’t answer, 2 times' }).click();
		await expect(row(page, 'Your provider')).toContainText('Not working');
	});

	test('opens the row that fails when an outage begins, and closes it at the end', async ({
		page
	}) => {
		await signedIn(page, 'quiet');
		await expect(heading(page)).toHaveText('Everything works');
		// The made-up router reads the scenario from the page's address, with each question.
		const become = (scenario: string) =>
			page.evaluate((to) => {
				history.replaceState(history.state, '', `/?scenario=${to}#/`);
			}, scenario);
		await become('outage');
		await askAgain(page);
		await expect(row(page, 'Your provider')).toContainText('Unplug the modem');
		await become('quiet');
		await askAgain(page);
		await expect(heading(page)).toHaveText('Everything works');
		await expect(parts(page).getByRole('list')).toHaveCount(0);
	});

	test('claims nothing before the router answers', async ({ page }) => {
		let answer = () => {};
		const asked = new Promise<void>((resolve) => (answer = resolve));
		await page.route('**/*', async (route) => {
			if (route.request().method() === 'POST') await asked;
			await route.continue();
		});
		await signedIn(page, 'default');
		await expect(heading(page)).toHaveText('Checking your network');
		await expect(row(page, 'Internet')).toContainText('Checking');
		await expect(page.getByRole('img', { name: 'Checking' })).toBeVisible();
		answer();
		await expect(heading(page)).toHaveText('Everything works');
	});

	test('has no Wi-Fi row on a router without Wi-Fi', async ({ page }) => {
		await signedIn(page, 'no-wifi');
		await expect(row(page, 'Wired')).toBeVisible();
		await expect(row(page, 'Wi-Fi')).toHaveCount(0);
	});

	test('says before sign-in that the status is unknown', async ({ page }) => {
		await open(page, 'busy');
		await expect(page.getByRole('status')).toContainText('The internet status is unknown');
	});

	for (const [scenario, title] of [
		['checking', 'Checking your network'],
		['busy', 'Your network couldn’t be checked'],
		['unreachable', 'Your router doesn’t answer'],
		['missing', 'Lanvyr’s checks aren’t running']
	] as const) {
		test(`${scenario}: never says that everything works`, async ({ page }) => {
			await signedIn(page, scenario);
			await expect(heading(page)).toHaveText(title);
		});
	}
});

test.describe('the navigation', () => {
	const links = (page: Page) =>
		page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^(?!Open LuCI)/ });

	test('is a side bar, with LuCI and signing out on one line at the bottom', async ({ page }) => {
		test.skip(onPhone(), 'A phone has a button for it.');
		await signedIn(page, 'default');
		await expect(page.getByRole('banner').getByText('Lanvyr', { exact: true })).toBeVisible();
		await expect(links(page)).toHaveText(['Dashboard', 'Devices', 'Networks']);
		await expect(menuButton(page)).toBeHidden();
		const luci = (await page.getByRole('link', { name: 'Open LuCI' }).boundingBox())!;
		const out = (await page.getByRole('button', { name: 'Sign out' }).boundingBox())!;
		expect(luci.y).toBe(out.y);
		expect(luci.y).toBeGreaterThan(800);
	});

	test('opens on a phone from a button with the name of the page', async ({ page }) => {
		test.skip(!onPhone(), 'A desktop has the side bar.');
		await signedIn(page, 'default', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae4');
		await expect(page.getByRole('banner').getByText('Lanvyr', { exact: true })).toBeVisible();
		await expect(menuButton(page)).toHaveText('Devices');
		await expect(links(page)).toHaveCount(0);

		await menuButton(page).press('Enter');
		await expect(links(page)).toHaveText(['Dashboard', 'Devices', 'Networks']);
		await expect(page.getByRole('link', { name: 'Open LuCI' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
		const { violations } = await new AxeBuilder({ page }).analyze();
		expect(violations.map(({ id }) => id)).toEqual([]);

		// The keyboard stays in what is visible, and Escape closes the navigation alone.
		await page.keyboard.press('Tab');
		await expect(links(page).first()).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(links(page)).toHaveCount(0);
		await expect(menuButton(page)).toBeFocused();
		await expect(page.getByRole('heading', { name: 'Work-laptop' })).toBeVisible();

		await visit(page, 'Networks');
		await expect(heading(page)).toHaveText('4 Networks');
		await expect(links(page)).toHaveCount(0);
		await expect(menuButton(page)).toHaveText('Networks');
		// Also when it is the page that is already open.
		await visit(page, 'Networks');
		await expect(links(page)).toHaveCount(0);
	});

	test('leaves the page usable when a phone turns while it is open', async ({ page }) => {
		test.skip(!onPhone(), 'A desktop has the side bar.');
		await signedIn(page, 'default', '/devices');
		await menuButton(page).click();
		await page.setViewportSize({ width: 1024, height: 768 });
		await page.getByRole('link', { name: 'NAS', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'NAS', exact: true })).toBeFocused();
	});
});

test.describe('the devices', () => {
	const detail = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

	test('have the first one open beside the list, without a sign of it', async ({ page }) => {
		test.skip(onPhone(), 'A phone shows the list first.');
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await signedIn(page, 'default');
		await expect(heading(page)).toHaveText('Everything works');
		const entries = await page.evaluate(() => history.length);
		// Everything that moves from here on.
		await page.evaluate(() => {
			const moved: unknown[] = [];
			Object.assign(window, { moved });
			// eslint-disable-next-line @typescript-eslint/unbound-method -- called on its element below
			const animate = Element.prototype.animate;
			Element.prototype.animate = function (...args) {
				if (this.closest('main')) moved.push(args[0]);
				return animate.apply(this, args);
			};
		});
		const moved = () => page.evaluate(() => (window as unknown as { moved: [] }).moved.length);
		await visit(page, 'Devices');
		await expect(detail(page, 'Printer')).toContainText('192.168.30.87');
		await expect(devices(page).first()).toHaveAttribute('aria-current', 'true');
		await expect(page.locator('main :focus')).toHaveCount(0);
		await expect(page).toHaveURL(/#\/devices$/);
		expect(await page.evaluate(() => history.length)).toBe(entries + 1);
		const quiet = await moved();

		// The one that somebody opens comes in, and says so.
		await deviceRow(page, 'NAS').getByRole('link').click();
		await expect(page.getByRole('heading', { name: 'NAS', exact: true })).toBeFocused();
		expect(await moved()).toBeGreaterThan(quiet);
		expect(quiet).toBe(0);
	});

	test('come first on a phone, and open as a page of their own', async ({ page }) => {
		test.skip(!onPhone(), 'A desktop shows both.');
		await signedIn(page, 'default', '/devices');
		await expect(devices(page)).toHaveCount(8);
		await expect(page.getByRole('heading')).toHaveText(['8 Devices']);
		await devices(page).first().click();
		await expect(page.getByRole('heading')).toHaveText(['Printer']);
		await expect(devices(page)).toHaveCount(0);
		await page.getByRole('link', { name: 'All devices' }).click();
		await expect(devices(page).first()).toBeFocused();
	});

	test('have their address below their name, or what is wrong in its place', async ({ page }) => {
		await signedIn(page, 'wakes', '/devices');
		await expect(deviceRow(page, 'NAS')).toHaveText(/NAS\s+192\.168\.1\.10\s*$/);
		await expect(deviceRow(page, 'Printer')).toHaveText(/Printer\s+Very weak signal\s*$/);
		await expect(deviceRow(page, 'Server')).toHaveText(/Server\s+Not connected\s+Wake\s*$/);
	});

	test('stay open when the search hides them, but only if somebody opened them', async ({
		page
	}) => {
		test.skip(onPhone(), 'A phone shows one of the two.');
		await signedIn(page, 'default', '/devices');
		await expect(detail(page, 'Printer')).toBeVisible();
		await page.getByLabel('Find a device').fill('laptop');
		await expect(detail(page, 'Old-laptop')).toBeVisible();
		await expect(page.getByLabel('Find a device')).toBeFocused();
		await devices(page).filter({ hasText: 'Work-laptop' }).click();
		await page.getByLabel('Find a device').fill('9b:e9');
		await expect(devices(page)).toHaveText(['NAS']);
		await expect(detail(page, 'Work-laptop')).toBeVisible();
		// Its row isn't there to go back to.
		await page.getByRole('heading', { name: 'Work-laptop' }).focus();
		await page.keyboard.press('Escape');
		await expect(page.getByLabel('Find a device')).toBeFocused();
	});

	test('keep the one that is open by default when the order changes', async ({ page }) => {
		test.skip(onPhone(), 'A phone shows the list first.');
		type Answer = { result: [number, { clients: { name: string; connection: object }[] }] };
		let weaker = false;
		await page.route('**/ubus', async (route) => {
			if (!route.request().postData()?.includes('"clients"')) return route.continue();
			const response = await route.fetch();
			const json = (await response.json()) as Answer;
			if (weaker)
				for (const client of json.result[1].clients)
					if (client.name === 'Tablet')
						client.connection = { type: 'wifi', band: '5', signal: -89 };
			await route.fulfill({ response, json });
		});
		await signedIn(page, 'default', '/devices');
		await expect(detail(page, 'Printer')).toBeVisible();
		weaker = true;
		await askAgain(page);
		await expect(devices(page).first()).toHaveText('Tablet');
		await expect(detail(page, 'Printer')).toBeVisible();
		await page.unrouteAll({ behavior: 'ignoreErrors' });
	});

	test('open none by default before the first check', async ({ page }) => {
		await signedIn(page, 'checking', '/devices');
		await expect(page.getByRole('heading')).toHaveText(['Looking for devices']);
		await signedIn(page, 'unreachable', '/devices');
		await expect(page.getByRole('heading')).toHaveText(['Your router doesn’t answer']);
	});

	test('list the weakest first, and can be searched and filtered', async ({ page }) => {
		await signedIn(page, 'default', '/devices');
		await expect(heading(page)).toHaveText('8 Devices');
		await expect(devices(page)).toHaveCount(8);
		await expect(devices(page).first()).toHaveText('Printer');

		await page.getByRole('button', { name: 'Wired 2' }).click();
		await expect(devices(page)).toHaveText(['Living-room-TV', 'NAS']);
		await page.getByLabel('Find a device').fill('192.168.1.10');
		await expect(devices(page)).toHaveText(['NAS']);
		await page.getByLabel('Find a device').fill('nothing');
		await page.getByRole('button', { name: 'Show all devices' }).click();
		await expect(devices(page)).toHaveCount(8);
	});

	test('are walked through with the keyboard, from the search field on', async ({ page }) => {
		await signedIn(page, 'default', '/devices');
		const search = page.getByLabel('Find a device');
		await search.focus();
		await page.keyboard.press('ArrowDown');
		await expect(devices(page).first()).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(devices(page).nth(1)).toBeFocused();
		await page.keyboard.press('ArrowUp');
		await page.keyboard.press('ArrowUp');
		await expect(search).toBeFocused();
	});

	test('open with the keyboard, and close back to where it was', async ({ page }) => {
		await signedIn(page, 'default', '/devices');
		await page.getByRole('link', { name: 'Kitchen-speaker' }).press('Enter');
		await expect(page.getByRole('heading', { name: 'Kitchen-speaker' })).toBeFocused();
		await expect(page.getByRole('list', { name: 'How it reaches the internet' })).toContainText(
			/Internet.*Works.*Your router.*Works.*Wi-Fi 5 GHz.*Weak, -74\sdBm/s
		);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('link', { name: 'Kitchen-speaker' })).toBeFocused();
	});

	test('return to the row that was open, also when the router was away meanwhile', async ({
		page
	}) => {
		await signedIn(page, 'default', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae9');
		await expect(page.getByRole('heading', { name: 'NAS' })).toBeFocused();
		await page.route('**/ubus', (route) => route.abort());
		await askAgain(page);
		await expect(heading(page)).toHaveText('Your router doesn’t answer');
		await page.unrouteAll({ behavior: 'ignoreErrors' });
		await askAgain(page);
		await expect(page.getByRole('heading', { name: 'NAS' })).toBeVisible();
		await visit(page, 'Devices');
		await expect(page.getByRole('link', { name: 'NAS', exact: true })).toBeFocused();
	});

	test('say when a device is gone', async ({ page }) => {
		await signedIn(page, 'default', '/devices/00%3A00%3A00%3A00%3A00%3A00');
		await expect(page.getByRole('heading', { name: 'This device isn’t connected' })).toBeVisible();
		// Without any device, there is nothing to search in.
		await signedIn(page, 'no-clients', '/devices/00%3A00%3A00%3A00%3A00%3A00');
		await expect(page.getByRole('heading', { name: 'This device isn’t connected' })).toBeVisible();
		await expect(page.getByLabel('Find a device')).toHaveCount(0);
	});

	test('say what is unknown', async ({ page }) => {
		await signedIn(page, 'long', '/devices');
		await expect(deviceRow(page, 'Unnamed device').first()).toContainText('Unknown address');
		await signedIn(page, 'busy', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae4');
		await expect(page.getByRole('heading', { name: 'Work-laptop' })).toBeFocused();
		await expect(page.getByRole('list', { name: 'How it reaches the internet' })).toContainText(
			/Internet.*Not checked.*Your router.*Not checked/s
		);
	});

	test('say that the router stopped answering, with a device open', async ({ page }) => {
		await signedIn(page, 'unreachable', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae4');
		await expect(page.getByRole('heading')).toHaveText('Your router doesn’t answer');
	});

	test('say on which day a device connected long ago', async ({ page }) => {
		await signedIn(page, 'default', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae9');
		await expect(page.getByText(/^\d+ \w+ \d{4}, \d\d:\d\d$/)).toBeVisible();
		await signedIn(page, 'default', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae8');
		await expect(page.getByText(/^Before \d+ \w+ \d{4}, \d\d:\d\d$/)).toBeVisible();
	});

	test('do not blame a device for an outage', async ({ page }) => {
		await signedIn(page, 'outage', '/devices/3c%3A2a%3Af4%3A10%3A9b%3Ae4');
		await expect(page.getByText('The internet is down for every device')).toBeVisible();
	});
});

test.describe('the networks', () => {
	/** The name of a row, for the eye. On a desktop, a screen reader gets it in each network instead. */
	const rowName = (page: Page, name: string) =>
		page
			.locator(onPhone() ? 'dt' : 'main [aria-hidden="true"] > div')
			.filter({ hasText: new RegExp(`^${name}$`) });

	test('show what each one can reach', async ({ page }) => {
		await signedIn(page, 'default');
		await visit(page, 'Networks');
		await expect(heading(page)).toHaveText('4 Networks');
		await expect(fact(page, 'Guest', 'Can reach')).toHaveText('Internet');
		await expect(fact(page, 'IoT', 'Can reach').getByRole('listitem')).toHaveText([
			/^Internet,\s+some traffic$/,
			/^Home Network,\s+some traffic$/
		]);
		await expect(fact(page, 'Management', 'Can reach')).toHaveText('Nothing else');
		await expect(network(page, 'Management')).toContainText('Not active');
	});

	test('have the names of the rows once, in words, in two groups', async ({ page }) => {
		await openNetworks(page);
		await expect(heading(page)).toHaveText('4 Networks');
		// Below one another on a phone, each network has its own.
		await expect(rowName(page, 'Cable ports')).toHaveCount(onPhone() ? 4 : 1);
		const top = async (name: string) => (await rowName(page, name).first().boundingBox())!.y;
		expect(await top('Can reach')).toBeLessThan(await top('Wi-Fi'));
		expect(await top('Wi-Fi')).toBeLessThan(await top('Cable ports'));
	});

	test('scroll beside the names of the rows when they do not fit', async ({ page }) => {
		test.skip(onPhone(), 'On a phone, the networks are below one another.');
		await page.setViewportSize({ width: 1024, height: 768 });
		await openNetworks(page, 'long');
		const region = page.getByRole('region', { name: 'Networks', exact: true });
		const name = rowName(page, 'Cable ports');
		const before = await name.boundingBox();
		await region.evaluate((element) => element.scrollTo({ left: element.scrollWidth }));
		await expect(network(page, 'Media')).toBeInViewport();
		expect(await name.boundingBox()).toEqual(before);
		expect(await sideways(page)).toBe(0);
	});

	test('show a control that gets the focus behind the names of the rows', async ({ page }) => {
		test.skip(onPhone(), 'On a phone, the networks are below one another.');
		await page.setViewportSize({ width: 1024, height: 768 });
		await openNetworks(page, 'long');
		const region = page.getByRole('region', { name: 'Networks', exact: true });
		await region.evaluate((element) => element.scrollTo({ left: element.scrollWidth }));
		await network(page, 'The Cameras Around The House')
			.getByRole('button', { name: /^Change the addresses/ })
			.focus();
		// From the last network back to the first, which the names covered.
		for (let step = 0; step < 12; step++) {
			await page.keyboard.press('Shift+Tab');
			const names = (await rowName(page, 'Cable ports').boundingBox())!;
			const control = (await page.locator(':focus').boundingBox())!;
			expect(control.x).toBeGreaterThanOrEqual(names.x + names.width);
		}
		// And forward again, past the right edge.
		for (let step = 0; step < 12; step++) {
			await page.keyboard.press('Tab');
			const control = (await page.locator(':focus').boundingBox())!;
			expect(control.x + control.width).toBeLessThan(1024);
		}
	});

	test('have no page for a row that does not exist', async ({ page }) => {
		await signedIn(page, 'default', '/networks/nowhere');
		await expect(heading(page)).toHaveText('This page doesn’t exist');
	});

	test('open the devices of one network, and only those', async ({ page }) => {
		await signedIn(page, 'default', '/networks');
		await fact(page, 'IoT', 'Devices').getByRole('link', { name: '2 devices' }).click();
		await expect(page.getByRole('button', { name: 'IoT 2' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(devices(page)).toHaveText(['Printer', 'Kitchen-speaker']);
		await visit(page, 'Dashboard');
		// Before the dashboard opens, the list of devices is still the same one, with its filter.
		await expect(devices(page)).toHaveCount(0);
		await visit(page, 'Devices');
		await expect(devices(page)).toHaveCount(8);
	});

	test('have an address for the devices of each one', async ({ page }) => {
		await signedIn(page, 'default', '/devices?network=guest');
		await expect(devices(page)).toHaveText(['Tablet']);
		await page.reload();
		await expect(devices(page)).toHaveText(['Tablet']);
	});

	test('leave out what a simple network does not have', async ({ page }) => {
		await signedIn(page, 'quiet', '/networks');
		await expect(heading(page)).toHaveText('1 Network');
		await expect(fact(page, 'Home Network', 'Cable ports')).toHaveText(/lan1\s*lan2\s*lan3\s*lan4/);
		await expect(fact(page, 'Home Network', 'VLAN')).toHaveCount(0);
	});

	test('say what is unknown', async ({ page }) => {
		await signedIn(page, 'long', '/networks');
		await expect(fact(page, 'The Cameras Around The House', 'Can reach')).toHaveText('Unknown');
		// A device whose network is unknown could be in this one.
		await expect(fact(page, 'Work', 'Devices')).toHaveText('Unknown');
		await expect(fact(page, 'Work', 'VLAN')).toHaveText('40 and 50');
		await expect(fact(page, 'Work', 'Gives out (DHCP)')).toHaveText(
			/Only fixed addresses\s+for 12 hours/
		);
		await signedIn(page, 'missing', '/networks');
		await expect(fact(page, 'Guest', 'Devices')).toHaveText('Unknown');
	});

	test('say that the router stopped answering', async ({ page }) => {
		await signedIn(page, 'unreachable', '/networks');
		await expect(page.getByRole('heading')).toHaveText('Your router doesn’t answer');
	});
});

test.describe('changing what a network gives out', () => {
	const edit = (page: Page, network: string) =>
		page.getByRole('button', { name: `Change the addresses of ${network}`, exact: true });
	const first = (page: Page) => page.getByLabel('First address');
	const last = (page: Page) => page.getByLabel('Last address');
	const lease = (page: Page) => page.getByLabel('Lease time');
	const given = (page: Page, network: string) => fact(page, network, 'Gives out (DHCP)');

	test('takes a new range and lease time, and confirms by itself', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Home Network').click();
		await expect(first(page)).toBeFocused();
		await expect(last(page)).toHaveValue('192.168.1.249');
		await first(page).fill(' 192.168.1.20 ');
		await last(page).fill('192.168.1.30');
		await lease(page).selectOption('1 day');
		const calls = sent(page, 'set_dhcp');
		await apply(page);
		await expect(dialog(page)).toContainText(/Changing Home Network.*is undone in \d+ seconds/s);
		await expect(dialog(page)).toHaveCount(0);
		await expect(given(page, 'Home Network')).toHaveText(
			/192\.168\.1\.20\s+to\s+192\.168\.1\.30\s+for 1 day/
		);
		await expect(given(page, 'Guest')).toContainText('192.168.20.100');
		expect(calls).toEqual([
			{ network: 'lan', from: '192.168.1.20', to: '192.168.1.30', lease: 86_400 },
			{}
		]);
	});

	test('sends only what changed', async ({ page }) => {
		await openNetworks(page, 'long');
		const calls = sent(page, 'set_dhcp');
		// One that keeps addresses for good, and one that gives out only fixed ones.
		await edit(page, 'The Cameras Around The House').click();
		await expect(lease(page).locator('option:checked')).toHaveText('For good');
		await lease(page).selectOption('12 hours');
		await apply(page);
		await expect(dialog(page)).toHaveCount(0);
		await expect(given(page, 'The Cameras Around The House')).toContainText('for 12 hours');
		await edit(page, 'Work').click();
		await expect(first(page)).toHaveCount(0);
		await expect(lease(page)).toBeFocused();
		await lease(page).selectOption('For good');
		await apply(page);
		await expect(given(page, 'Work')).toContainText('for good');
		await expect(dialog(page)).toHaveCount(0);
		expect(calls).toEqual([
			{ network: 'the_cameras_around_the_house', lease: 43_200 },
			{},
			{ network: 'work', lease: 0 },
			{}
		]);
	});

	test('says when DHCP isn’t running, and doesn’t show the range as given out', async ({
		page
	}) => {
		await openNetworks(page, 'dhcp-stopped');
		await expect(heading(page)).toHaveText('DHCP isn’t running');
		await expect(page.getByText('If this stays, restart the router.')).toHaveCount(1);
		await expect(given(page, 'Home Network')).toHaveText('Not running');
		await expect(given(page, 'Management')).toHaveText('Off');
		await edit(page, 'Home Network').click();
		await expect(first(page)).toHaveValue('192.168.1.100');
	});

	test('offers nothing to change where DHCP is off', async ({ page }) => {
		await openNetworks(page);
		await expect(given(page, 'Management')).toHaveText('Off');
		await expect(edit(page, 'Management')).toHaveCount(0);
	});

	test('refuses what can’t work, and leaves without a change', async ({ page }) => {
		await openNetworks(page);
		const calls = sent(page, 'set_dhcp');
		await edit(page, 'Home Network').click();
		for (const wrong of [
			'',
			'router',
			'192.168.1',
			'192.168.2.20',
			'192.168.1.0',
			'192.168.1.256'
		]) {
			await first(page).fill(wrong);
			await apply(page);
			await expect(page.getByText('From 192.168.1.1 to 192.168.1.254.')).toBeVisible();
			await expect(first(page)).toBeFocused();
		}
		await first(page).fill('192.168.1.1');
		await expect(page.getByText('This is the router’s own address.')).toBeVisible();
		// A text would sort 90 after 100.
		await first(page).fill('192.168.1.100');
		await last(page).fill('192.168.1.90');
		await apply(page);
		await expect(page.getByText('The last address comes before the first.')).toBeVisible();
		await expect(last(page)).toBeFocused();
		const { violations } = await new AxeBuilder({ page }).analyze();
		expect(violations.map(({ id }) => id)).toEqual([]);
		expect(await sideways(page)).toBe(0);

		await page.keyboard.press('Escape');
		await expect(edit(page, 'Home Network')).toBeFocused();
		await edit(page, 'Home Network').press('Enter');
		await expect(last(page)).toHaveValue('192.168.1.249');
		await apply(page);
		await expect(edit(page, 'Home Network')).toBeFocused();
		expect(calls).toEqual([]);
	});

	test('says that the router undid the change', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Home Network').click();
		await last(page).fill('192.168.1.200');
		await cutOffAfter(page, 'set_dhcp');
		await apply(page);
		await expect(dialog(page)).toContainText('Your router doesn’t answer');
		await page.reload();
		await expect(dialog(page)).toContainText('Your router doesn’t answer');
		await page.clock.fastForward(91_000);
		await expect(dialog(page)).toContainText('should give out the old addresses again');
		await rollBack(page);
		await expect(dialog(page)).toContainText('Your old addresses are back');
		await page.getByRole('button', { name: 'Close' }).click();
		await expect(dialog(page)).toHaveCount(0);
		await expect(given(page, 'Home Network')).toContainText('192.168.1.249');
	});
});

test.describe('changing the cable ports of a network', () => {
	const edit = (page: Page, network: string) =>
		page.getByRole('button', { name: `Change the cable ports of ${network}`, exact: true });
	const port = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true });
	/** A port in the form, with what is on its cable. */
	const row = (page: Page, name: string) =>
		page.getByRole('list', { name: 'Cable ports' }).getByRole('listitem').filter({ hasText: name });
	const ports = (page: Page, network: string) =>
		fact(page, network, 'Cable ports').getByRole('listitem');

	/** Whether the network of the form also has the port, for devices that tell networks apart. */
	const also = (page: Page, name: string) => row(page, name).getByRole('checkbox');

	test('moves a port from one network to another, and confirms by itself', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Guest').click();
		await expect(port(page, 'lan1')).toBeFocused();
		// Only this network gets or loses a port here.
		await expect(port(page, 'lan3').getByRole('option')).toHaveText(['Home Network', 'Guest']);
		await expect(port(page, 'lan3').locator('option:checked')).toHaveText('Home Network');
		await port(page, 'lan3').selectOption('Guest');
		await expect(row(page, 'lan3')).toContainText('lan3 leaves Home Network.');
		await expect(row(page, 'lan3')).toContainText('Living-room-TV moves to Guest.');
		// It's in the network now, so there's nothing to add.
		await expect(also(page, 'lan3')).toHaveCount(0);
		await row(page, 'lan4').getByText('Also in Guest (tagged)').click();
		await expect(also(page, 'lan4')).toBeChecked();
		await expect(row(page, 'lan4')).not.toContainText('leaves');
		const calls = sent(page, 'set_ports');
		await apply(page);
		await expect(dialog(page)).toContainText(/Changing Guest.*is undone in \d+ seconds/s);
		await expect(dialog(page)).toHaveCount(0);
		await expect(edit(page, 'Guest')).toBeFocused();
		await expect(ports(page, 'Guest')).toHaveText(['lan3', /^lan4\s+tagged$/]);
		await expect(ports(page, 'Home Network')).toHaveText(['lan1', 'lan2']);
		await expect(ports(page, 'IoT')).toHaveText([/^lan3\s+tagged$/]);
		await expect(ports(page, 'Management')).toHaveText(['lan4']);
		expect(calls).toEqual([{ networks: { guest: { lan3: 'untagged', lan4: 'tagged' } } }, {}]);
	});

	test('moves ports to other networks from the one that has them', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Home Network').click();
		await expect(port(page, 'lan1').getByRole('option')).toHaveText([
			'Home Network',
			'Guest',
			'IoT',
			'Management',
			'No network'
		]);
		await port(page, 'lan1').selectOption('IoT');
		await expect(row(page, 'lan1')).toContainText('NAS moves to IoT.');
		await port(page, 'lan2').selectOption('Guest');
		await expect(row(page, 'lan2')).toContainText('lan2 leaves Home Network.');
		await expect(also(page, 'lan2')).toHaveAccessibleName('Also in Home Network (tagged), lan2');
		await also(page, 'lan2').check();
		await expect(row(page, 'lan2')).not.toContainText('leaves');
		const calls = sent(page, 'set_ports');
		await apply(page);
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page)).toHaveCount(0);
		await expect(ports(page, 'Home Network')).toHaveText([/^lan2\s+tagged$/, 'lan3']);
		await expect(ports(page, 'IoT')).toHaveText(['lan1', /^lan3\s+tagged$/]);
		await expect(ports(page, 'Guest')).toHaveText(['lan2']);
		expect(calls).toEqual([
			{
				networks: {
					iot: { lan1: 'untagged' },
					lan: { lan1: 'off', lan2: 'tagged' },
					guest: { lan2: 'untagged' }
				}
			},
			{}
		]);
	});

	test('shows which ports have a cable, and how fast it is', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'IoT').click();
		await expect(row(page, 'lan1')).toContainText('1 Gbit/s');
		await expect(row(page, 'lan2')).toContainText('Not connected');
		await expect(row(page, 'lan3')).toContainText('100 Mbit/s');
		await expect(row(page, 'lan4')).toContainText('Cable unknown');
		await expect(row(page, 'sfp')).toContainText('Connected');
		await expect(port(page, 'lan2')).toHaveAccessibleDescription('Not connected');
	});

	test('names every device that a change moves or cuts off', async ({ page }) => {
		const replug = page.getByText('unplug its cable');
		await openNetworks(page, 'switch');
		await edit(page, 'IoT').click();
		await expect(replug).toHaveCount(0);
		// Nothing is on it.
		await port(page, 'lan2').selectOption('IoT');
		await expect(replug).toHaveCount(0);
		// Behind a switch, several devices share one port.
		await port(page, 'lan3').selectOption('IoT');
		await expect(row(page, 'lan3')).toContainText(
			'Living-room-TV, Camera, Console, Desktop, Radio, Scanner, and 192.168.1.65 move to IoT.'
		);
		await expect(replug).toBeVisible();
		await port(page, 'lan3').selectOption('Home Network');
		await expect(row(page, 'lan3')).not.toContainText('move');
		await page.getByRole('button', { name: 'Cancel' }).click();

		await edit(page, 'Home Network').click();
		await port(page, 'lan1').selectOption('No network');
		await expect(row(page, 'lan1')).toContainText('lan1 won’t be in any network.');
		await expect(row(page, 'lan1')).toContainText('NAS loses its connection to Home Network.');
		// IoT still has this one, for devices that tell networks apart.
		await port(page, 'lan3').selectOption('No network');
		await expect(row(page, 'lan3')).not.toContainText('won’t be in any network');
	});

	test('names the devices that tell networks apart, from both networks', async ({ page }) => {
		await openNetworks(page, 'trunk');
		// They get IoT with a tag now, and wouldn't any more.
		for (const network of ['Home Network', 'IoT']) {
			await edit(page, network).click();
			await port(page, 'lan3').selectOption('IoT');
			await expect(row(page, 'lan3')).toContainText('Living-room-TV moves to IoT.');
			await expect(row(page, 'lan3')).toContainText('Access-point loses its connection to IoT.');
			await page.getByRole('button', { name: 'Cancel' }).click();
		}
		// The router has seen this one on a cable, and doesn't know on which.
		await edit(page, 'Guest').click();
		await port(page, 'lan4').selectOption('Guest');
		await expect(row(page, 'lan4')).toContainText('Lanvyr can’t tell which devices are on lan4.');
		await port(page, 'lan1').selectOption('Guest');
		await expect(row(page, 'lan1')).toContainText('NAS moves to Guest.');
		await expect(row(page, 'lan1')).not.toContainText('can’t tell');
	});

	test('takes two networks on one VLAN as one', async ({ page }) => {
		await openNetworks(page, 'alias');
		await edit(page, 'Office').click();
		await expect(port(page, 'lan1').locator('option:checked')).toHaveText(
			'Home Network and Office'
		);
		await port(page, 'lan1').selectOption('IoT');
		const calls = sent(page, 'set_ports');
		await apply(page);
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page)).toHaveCount(0);
		expect(calls).toEqual([
			{ networks: { iot: { lan1: 'untagged' }, office: { lan1: 'off' } } },
			{}
		]);
	});

	test('says that it’s applying, and doesn’t cancel what the router already has', async ({
		page
	}) => {
		await openNetworks(page);
		await edit(page, 'IoT').click();
		await port(page, 'lan2').selectOption('IoT');
		let answer = () => {};
		const answered = new Promise<void>((resolve) => (answer = resolve));
		await page.route('**/ubus', async (route) => {
			if (route.request().postData()?.includes('set_ports')) await answered;
			await route.continue();
		});
		await apply(page);
		await expect(page.getByRole('button', { name: 'Applying…' })).toBeFocused();
		await page.keyboard.press('Escape');
		// Playwright would wait until the button works again.
		await page.getByRole('button', { name: 'Cancel' }).click({ force: true });
		await expect(port(page, 'lan2')).toBeVisible();
		answer();
		await expect(dialog(page)).toContainText('unplug its cable and plug it in again');
		await expect(dialog(page)).toHaveCount(0);
	});

	test('says when it can’t tell which devices a change moves', async ({ page }) => {
		await page.route('**/ubus', (route) =>
			route.request().postData()?.includes('"clients"') ? route.abort() : route.continue()
		);
		await openNetworks(page);
		await edit(page, 'IoT').click();
		await port(page, 'lan1').selectOption('IoT');
		await expect(row(page, 'lan1')).toContainText('Lanvyr can’t tell which devices are on lan1.');
		await port(page, 'lan2').selectOption('IoT');
		await expect(row(page, 'lan2')).not.toContainText('can’t tell');
	});

	test('takes the last port of a network, and gives one back', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Management').click();
		await port(page, 'lan4').selectOption('No network');
		await expect(page.getByText('lan4 won’t be in any network.')).toBeVisible();
		await apply(page);
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page)).toHaveCount(0);
		await expect(fact(page, 'Management', 'Cable ports')).toHaveText('None');
		await edit(page, 'Management').click();
		await also(page, 'lan1').check();
		await apply(page);
		await expect(ports(page, 'Management')).toHaveText([/^lan1\s+tagged$/]);
	});

	test('offers only what can work, and leaves without a change', async ({ page }) => {
		await openNetworks(page, 'quiet');
		await expect(ports(page, 'Home Network')).toHaveCount(4);
		await expect(edit(page, 'Home Network')).toHaveCount(0);

		await openNetworks(page);
		const calls = sent(page, 'set_ports');
		await edit(page, 'Home Network').click();
		// The internet comes in on this one.
		await expect(port(page, 'sfp')).toHaveCount(0);
		await expect(row(page, 'sfp')).toContainText('Not one of your networks');
		await also(page, 'sfp').check();
		await port(page, 'lan1').selectOption('No network');
		const { violations } = await new AxeBuilder({ page }).analyze();
		expect(violations.map(({ id }) => id)).toEqual([]);
		expect(await sideways(page)).toBe(0);
		await page.keyboard.press('Escape');
		await expect(edit(page, 'Home Network')).toBeFocused();
		await edit(page, 'Home Network').press('Enter');
		await expect(port(page, 'lan1').locator('option:checked')).toHaveText('Home Network');
		await apply(page);
		await expect(edit(page, 'Home Network')).toBeFocused();
		expect(calls).toEqual([]);
	});

	test('says that the router undid a change that cut this device off', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Home Network').click();
		await port(page, 'lan1').selectOption('No network');
		await cutOffAfter(page, 'set_ports');
		await apply(page);
		await expect(dialog(page)).toContainText('Your router doesn’t answer');
		await expect(dialog(page)).toContainText('If this device can’t get back to the router');
		await page.clock.fastForward(91_000);
		await expect(dialog(page)).toContainText('should have the old cable ports again');
		await rollBack(page);
		await expect(dialog(page)).toContainText('Your old cable ports are back');
		await page.getByRole('button', { name: 'Close' }).click();
		await expect(dialog(page)).toHaveCount(0);
		await expect(ports(page, 'Home Network')).toHaveText(['lan1', 'lan2', 'lan3']);
	});
});

test.describe('changing a Wi-Fi', () => {
	const edit = (page: Page, name: string) =>
		page.getByRole('button', { name: `Change ${name}`, exact: true });
	/** Applies a change, and cuts this device off from the router as soon as it has. Returns the way back. */
	async function cutOff(page: Page, change: { name?: string; password?: string }) {
		await openNetworks(page);
		await edit(page, 'Maple').click();
		if (change.name) await page.getByLabel('Name').fill(change.name);
		if (change.password) await page.getByLabel('Password').fill(change.password);
		await cutOffAfter(page, 'set_wifi');
		await apply(page);
		await expect(dialog(page)).toContainText('Join “');
		return () => page.unrouteAll({ behavior: 'ignoreErrors' });
	}

	test('takes a new name and password, and confirms by itself', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Maple').click();
		await expect(page.getByLabel('Name')).toBeFocused();
		await page.getByLabel('Name').fill('Acorn ');
		await page.getByLabel('Password').fill('correct horse');
		const calls: string[] = [];
		page.on('request', (request) => calls.push(request.postData() ?? ''));
		await apply(page);
		await expect(dialog(page)).toContainText(/Changing “Maple”.*is undone in \d+ seconds/s);
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page)).toHaveCount(0);
		await expect(edit(page, 'Acorn')).toBeVisible();
		await expect(edit(page, 'Maple guests')).toBeVisible();

		const sent = (method: string) => calls.filter((call) => call.includes(`"${method}"`));
		expect(sent('set_wifi')).toHaveLength(1);
		expect(sent('set_wifi')[0]).toContain(
			'{"sections":["lan_24","lan_5"],"ssid":"Acorn","password":"correct horse"}'
		);
		expect(sent('confirm')).toHaveLength(1);
		await page.reload();
		await expect(edit(page, 'Acorn')).toBeVisible();
		await expect(dialog(page)).toHaveCount(0);
	});

	test('says what to join when this device is cut off, and confirms when it is back', async ({
		page
	}) => {
		const back = await cutOff(page, { name: 'Acorn' });
		await expect(dialog(page)).toContainText('Join “Acorn” on this device');
		await expect(dialog(page)).toContainText('Don’t restart the router.');
		await back();
		await expect(dialog(page)).toHaveCount(0);
		await expect(edit(page, 'Acorn')).toBeVisible();
	});

	test('goes on waiting after the phone closed the page', async ({ page }) => {
		const back = await cutOff(page, { password: 'correct horse' });
		await expect(dialog(page)).toContainText('Join “Maple” again with the new password');
		await page.reload();
		await expect(dialog(page)).toContainText('Join “Maple” again with the new password');
		await back();
		await expect(dialog(page)).toHaveCount(0);
		await expect(edit(page, 'Maple')).toBeVisible();
	});

	/** Answers one method of the router in the test's own way. */
	const answer = (page: Page, method: string, result: (result: unknown[]) => unknown[]) =>
		page.route('**/ubus', async (route) => {
			if (!route.request().postData()?.includes(`"${method}"`)) return route.fallback();
			const response = await route.fetch();
			const json = (await response.json()) as { result: unknown[] };
			await route.fulfill({ response, json: { ...json, result: result(json.result) } });
		});

	test('ends when a radio never starts, and the router undid the change', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Maple').click();
		await page.getByLabel('Name').fill('Acorn');
		await answer(
			page,
			'networks',
			(result) =>
				JSON.parse(
					JSON.stringify(result).replaceAll('"applied":true', '"applied":false')
				) as unknown[]
		);
		await answer(page, 'has_change', () => [0, { configured: false }]);
		await apply(page);
		await expect(dialog(page)).toContainText('Changing “Maple”');
		await page.clock.fastForward(91_000);
		await expect(dialog(page)).toContainText('Your old Wi-Fi is back');
		await page.getByRole('button', { name: 'Close' }).click();
		// The browser reports a closed dialog a moment later, and only then does the page forget the change.
		await expect(dialog(page)).toHaveCount(0);
		await page.reload();
		await expect(heading(page)).toHaveText('4 Networks');
		await expect(dialog(page)).toHaveCount(0);
		await page.unrouteAll({ behavior: 'ignoreErrors' });
	});

	test('does not say that a new password is undone when a restart kept it', async ({ page }) => {
		const back = await cutOff(page, { password: 'correct horse' });
		await page.clock.fastForward(91_000);
		await expect(dialog(page)).toContainText('should have the old name');
		// Everything the dialog says from now on.
		await page.evaluate(() => {
			const said: (string | null)[] = [];
			Object.assign(window, { said });
			const dialog = document.querySelector('dialog')!;
			new MutationObserver(() => said.push(dialog.textContent)).observe(dialog, {
				childList: true,
				characterData: true,
				subtree: true
			});
		});
		await back();
		// rpcd forgot that it was waiting, and the made-up router still has the change.
		await answer(page, 'confirm', () => [5]);
		await expect(dialog(page)).toHaveCount(0);
		const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
		expect(said.join()).not.toContain('Your old Wi-Fi is back');
		await page.unrouteAll({ behavior: 'ignoreErrors' });
	});

	for (const change of [{ name: 'Acorn' }, { password: 'correct horse' }]) {
		test(`says that the router undid a new ${Object.keys(change)[0]}`, async ({ page }) => {
			await cutOff(page, change);
			await page.clock.fastForward(91_000);
			await expect(dialog(page)).toContainText('Join “Maple” on this device');
			await expect(dialog(page)).toContainText('should have the old name and password again');
			await rollBack(page);
			await expect(dialog(page)).toContainText('Your old Wi-Fi is back');
			const { violations } = await new AxeBuilder({ page }).analyze();
			expect(violations.map(({ id }) => id)).toEqual([]);
			await page.getByRole('button', { name: 'Close' }).click();
			await expect(dialog(page)).toHaveCount(0);
			await expect(edit(page, 'Maple')).toBeVisible();
			await page.reload();
			await expect(edit(page, 'Maple')).toBeVisible();
			await expect(dialog(page)).toHaveCount(0);
		});
	}

	test('refuses what can’t work, and leaves without a change', async ({ page }) => {
		await openNetworks(page);
		await edit(page, 'Maple').click();
		const name = page.getByLabel('Name');
		const password = page.getByLabel('Password');
		await name.fill('🌰'.repeat(9));
		await apply(page);
		await expect(page.getByText('This name is too long.')).toBeVisible();
		await expect(name).toBeFocused();
		await name.fill(' ');
		await expect(page.getByText('Enter a name.')).toBeVisible();
		await name.fill('Maple');
		await password.fill('seven77');
		await apply(page);
		await expect(page.getByText('At least 8 characters.')).toBeVisible();
		await expect(password).toBeFocused();
		await password.fill('gemütlich');
		await expect(page.getByText('without accents')).toBeVisible();
		const { violations } = await new AxeBuilder({ page }).analyze();
		expect(violations.map(({ id }) => id)).toEqual([]);
		expect(await sideways(page)).toBe(0);

		await page.keyboard.press('Escape');
		await expect(edit(page, 'Maple')).toBeFocused();
		await edit(page, 'Maple').press('Enter');
		await expect(password).toHaveValue('');
		await apply(page);
		await expect(dialog(page)).toHaveCount(0);
		await expect(edit(page, 'Maple')).toBeFocused();
	});

	test('keeps what was typed when the router refuses', async ({ page }) => {
		await openNetworks(page);
		await page.route('**/ubus', async (route) => {
			if (!route.request().postData()?.includes('set_wifi')) return route.continue();
			await route.fulfill({ json: { jsonrpc: '2.0', id: 1, result: [6] } });
		});
		await edit(page, 'Maple').click();
		await page.getByLabel('Name').fill('Acorn');
		await apply(page);
		await expect(page.getByRole('alert')).toHaveText(/Another change is still waiting/);
		await expect(page.getByLabel('Name')).toHaveValue('Acorn');
	});

	test('asks for no password where there is none', async ({ page }) => {
		await signedIn(page, 'long', '/networks');
		await edit(page, 'A-network-name-has-32-characters').click();
		await expect(page.getByLabel('Name')).toBeVisible();
		await expect(page.getByLabel('Password')).toHaveCount(0);
	});
});

test.describe('every page', () => {
	const smallest = { width: 1024, height: 768 };
	const pages = [
		...Object.keys(scenarios).map((scenario) => ({ scenario, route: '/', session: true })),
		...['default', 'no-clients', 'long'].map((scenario) => ({
			scenario,
			route: '/devices',
			session: true
		})),
		...['default', 'quiet', 'long', 'dhcp-stopped'].map((scenario) => ({
			scenario,
			route: '/networks',
			session: true
		})),
		...['3c%3A2a%3Af4%3A10%3A9b%3Ae2', '3c%3A2a%3Af4%3A10%3A9b%3Af0'].map((mac) => ({
			scenario: 'long',
			route: `/devices/${mac}`,
			session: true
		})),
		...['default', 'outage', 'unstable', 'first-visit'].map((scenario) => ({
			scenario,
			route: '/',
			session: false
		})),
		{ scenario: 'default', route: '/nowhere', session: true }
	];
	for (const { scenario, route, session } of pages) {
		test(`is accessible and fits: ${scenario} ${route}${session ? '' : ' signed out'}`, async ({
			page
		}) => {
			await (session ? signedIn : open)(page, scenario, route);
			// The narrowest screen with a side bar has the least room beside it.
			for (const size of [page.viewportSize()!, ...(onPhone() ? [] : [smallest])]) {
				await page.setViewportSize(size);
				await expect(heading(page)).toBeVisible();
				// The page has its content, and not only the title that it has while it loads.
				if (scenario !== 'checking')
					await expect(heading(page)).not.toHaveText(/^(Looking for|Reading your|Checking)/);
				// Only the colors differ, so one page shows both.
				for (const colorScheme of ['light', 'dark'] as const) {
					await page.emulateMedia({ colorScheme });
					// The colors of a button take a moment to change.
					await page.evaluate(() =>
						Promise.allSettled(
							document
								.getAnimations()
								.filter((animation) => animation instanceof CSSTransition)
								.map(({ finished }) => finished)
						)
					);
					const { violations } = await new AxeBuilder({ page })
						.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
						.analyze();
					expect(
						violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join('\n')}`),
						colorScheme
					).toEqual([]);
				}
				expect(await sideways(page)).toBe(0);
			}
		});
	}
});
