// The setting in the address, such as `#/networks?setting=dhcp:lan&field=lease`. The search links to it.
// With the hash router, the query is part of the hash.
// Context7: /sveltejs/kit, "Storing state in the URL"
import { page } from '$app/state';

export interface LinkedSetting {
	/** The id of the element that has the setting. */
	setting: string;
	/** The name of a field in its form, which opens. Without one, the form stays closed. */
	field?: string | undefined;
}

export const settingQuery = ({ setting, field }: LinkedSetting) =>
	new URLSearchParams({ setting, ...(field && { field }) }).toString();

export function linkedSetting(): LinkedSetting | undefined {
	const query = new URLSearchParams(page.url.hash.split('?')[1]);
	const setting = query.get('setting');
	return setting ? { setting, field: query.get('field') ?? undefined } : undefined;
}

/**
 * Puts the keyboard focus on a setting: its field, its first control, or its value. False when the page doesn't have it.
 */
export function focusSetting({ setting, field }: LinkedSetting): boolean {
	const place = document.getElementById(setting);
	if (!place) return false;
	const control = field ? `[name="${CSS.escape(field)}"]` : 'input, select, button';
	const target = place.querySelector<HTMLElement>(control) ?? place;
	target.focus({ preventScroll: true });
	target.scrollIntoView({ block: 'center', inline: 'center' });
	return true;
}
