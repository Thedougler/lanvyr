import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { productApi } from './dev/product-api.ts';

const router = process.env.LANVYR_ROUTER;

// The build is copied to the router's /www as it is: lanvyr.html, and everything it loads in lanvyr/.
// Context7: /sveltejs/kit, "adapter-static fallback" and "router type hash"
export default defineConfig({
	// A small font inside the CSS is a `data:` address, which the policy below blocks.
	// Context7: /vitejs/vite, "build.assetsInlineLimit"
	build: { assetsInlineLimit: 0 },
	server: router ? { proxy: { '/ubus': router, '/cgi-bin': router } } : {},
	plugins: [
		...(router ? [] : [productApi()]),
		tailwindcss(),
		sveltekit({
			adapter: adapter({ fallback: 'lanvyr.html' }),
			appDir: 'lanvyr',
			// uhttpd serves one error page for all unknown paths, LuCI's included, so the app needs the hash router (ADR 0001).
			router: { type: 'hash' },
			csp: {
				directives: {
					'default-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['none'],
					// Svelte sets inline styles for transitions.
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:']
				}
			}
		})
	]
});
