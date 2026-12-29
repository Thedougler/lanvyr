/** Copies text. `navigator.clipboard` exists only on HTTPS, and a router's address is HTTP. */
export async function copy(value: string): Promise<boolean> {
	if (window.isSecureContext) {
		try {
			await navigator.clipboard.writeText(value);
			return true;
		} catch {
			// The browser refused, for example without permission. The other way needs none.
		}
	}
	const area = document.createElement('textarea');
	area.value = value;
	area.style.position = 'fixed';
	area.style.opacity = '0';
	const focused = document.activeElement;
	document.body.append(area);
	area.select();
	// Deprecated, and the only way on HTTP.
	const copied = document.execCommand('copy');
	area.remove();
	if (focused instanceof HTMLElement) focused.focus();
	return copied;
}
