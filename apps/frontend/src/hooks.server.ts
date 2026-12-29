// Runs during the build only, for the one page it writes.
// Context7: /sveltejs/kit, "handle hook resolve preload font"
import type { Handle } from '@sveltejs/kit/hooks';

// The font of nearly all text loads with the page, so that no text changes its look afterwards.
const preload = ({ type, path }: { type: string; path: string }) =>
	type !== 'font' || path.includes('inter-latin-wght-normal');

export const handle: Handle = ({ event, resolve }) => resolve(event, { preload });
