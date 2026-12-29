# The product API is an rpcd plugin in ucode

The web interface calls a versioned ubus object, `lanvyr`, that rpcd loads from a ucode script. Its methods are domain
operations, such as listing clients. rpcd already provides sessions, access control lists, and configuration rollback, and
it runs on every OpenWrt router with LuCI.

## Considered options

- **Calling ubus and UCI from the web interface:** no code on the router. In exchange, every page would depend on
  OpenWrt's configuration format, and the browser would need broad write permissions.
- **A daemon in Go:** a richer runtime that uses more memory. It needs a build for each architecture and its own sign-in.

## Consequences

- An incompatible change to a method raises the number `api` that `lanvyr version` returns.
- Input validation happens in the product API. Validation in the web interface only gives earlier feedback.
- rpcd also serves LuCI. A slow method delays both. Run long work asynchronously.
