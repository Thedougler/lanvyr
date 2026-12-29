# The web interface is a SvelteKit single-page app

The web interface is a SvelteKit single-page app, built into static files that the router's uhttpd serves. Lanvyr needs
rich, interactive views, and the router can't run Node.js. With client-side rendering, the router only answers file
requests and API calls.

## Considered options

- **LuCI views:** no build step, but they tie Lanvyr to LuCI's look, navigation, and component model.
- **Server-side rendering:** needs a JavaScript server on the router.

## Consequences

- The app uses SvelteKit's hash router, with routes such as `/#/clients`. uhttpd has one error page for all unknown
  paths, LuCI's included, so it can't serve a fallback page for Lanvyr's paths alone.
- Every font and script comes from the router.
