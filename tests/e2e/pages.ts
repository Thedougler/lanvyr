import { test, type Page } from '@playwright/test';

export const onPhone = () => test.info().project.name === 'phone';

/** The button with the name of the current page, which opens the navigation on a phone. */
export const menuButton = (page: Page) =>
	page.getByRole('navigation', { name: 'Main' }).locator('button[aria-expanded]');

/** Opens another page with the navigation. */
export async function visit(page: Page, name: string) {
	if (onPhone()) await menuButton(page).click();
	await page.getByRole('link', { name, exact: true }).click();
}

/** The devices in the list, as the links that open them. */
export const devices = (page: Page) =>
	page.getByRole('list', { name: 'Devices', exact: true }).getByRole('link');

/** One device in the list, with its state and its button. */
export const deviceRow = (page: Page, name: string) =>
	page
		.getByRole('list', { name: 'Devices', exact: true })
		.getByRole('listitem')
		.filter({ has: page.getByRole('link', { name, exact: true }) });

/**
 * How far the page scrolls sideways, in pixels. Not with `innerWidth`, which grows with the page on a phone.
 * Context7: /microsoft/playwright, "isMobile viewport"
 */
export const sideways = (page: Page) =>
	page.evaluate(() => {
		const { scrollWidth, clientWidth } = document.documentElement;
		return scrollWidth - clientWidth;
	});
