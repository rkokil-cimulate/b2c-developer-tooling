---
'@salesforce/b2c-cli': minor
'@salesforce/b2c-tooling-sdk': minor
'@salesforce/b2c-agent-plugins': patch
---

Add `b2c mrt project manage-access set` to change whether a storefront is managed in Runtime Admin or Business Manager (`--ui`) and whether SCAPI (`--scapi`) and direct MRT API (`--legacy-mrt-api`) access are enabled. Changes are applied together after confirmation. The SDK adds `setStorefrontManageAccess()`.
