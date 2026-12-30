// Whether a page has room for its list and its detail side by side. The same width as `lg:` in the styles.
// Context7: /sveltejs/svelte, "MediaQuery svelte/reactivity"
import { MediaQuery } from 'svelte/reactivity';

export const wide = new MediaQuery('min-width: 64rem');
