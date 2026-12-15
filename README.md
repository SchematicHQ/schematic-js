# Schematic JavaScript Monorepo

This directory contains the core JavaScript/TypeScript packages and scripts for Schematic, including reusable components, React bindings, and utility scripts.

## Structure

- **components/**  
  The `schematic-components` package: Client-side React components for customer portals, checkouts, and more.  
  See [`components/README.md`](./components/README.md) for details.

- **react/**  
  The `schematic-react` package: React hooks and utilities for integrating Schematic into React apps.  
  See [`react/README.md`](./react/README.md) for details.

- **vue/**  
  The `schematic-vue` package: Vue composables and utilities for integrating Schematic into Vue apps.  
  See [`vue/README.md`](./vue/README.md) for details.

- **js/**  
  The core Schematic JS SDK: Core logic and utilities for interacting with Schematic APIs.  
  See [`js/README.md`](./js/README.md) for details.

- **scripts/**  
  Utility scripts for local development and testing.  
  - `test-components.sh`: Build and link components locally or with Vercel for testing in the demo app

## Development

The packages form one pnpm workspace. Run `pnpm install` from the repo root;
each package links its siblings from the workspace instead of installing them
from npm, so one PR can change `js`, `react` and `components` together.
`pnpm --filter "{./react}..." run build` builds a package and the siblings it
links, in dependency order. See the individual package READMEs for usage.

### Depending on a sibling package

- **Bundled siblings link with `workspace:*`.** `react`, `vue` and
  `components` bundle `schematic-js` (and `components` bundles
  `schematic-react`) from their devDependencies, so those ranges never reach
  consumers. Publishing rewrites them to the exact version.
- **Ranges that consumers see stay explicit.** The `schematic-react` peer range
  in `components` and the `schematic-js` dependency in `angular`
  (`workspace:^1.24.1`, published as `^1.24.1`) are floors. Raise one only
  when the package needs something newer from its sibling.
- **A package types itself by what it consumes, not by its upstream's whole
  contract.** `react` names the billing resources it serves and picks the
  client members it calls (`react/src/billing/contract`); `components` does
  the same against `react`. Keeping that narrow is what lets the floors above
  stay low.

### Releasing

Bump `version` in the `package.json` of each package you want to release, in
the same PR as the change. On merge, the Release workflow publishes every
package whose version is not on npm yet, in dependency order (`js`, then
`react`, `vue` and `angular`, then `components`), and tags the commit
`schematic-<package>@<version>`. A change to `js` reaches React users only once
`react` bumps too, since `react` bundles it.

## License

MIT

## Support

Need help? Please open a GitHub issue or reach out to [support@schematichq.com](mailto:support@schematichq.com).
