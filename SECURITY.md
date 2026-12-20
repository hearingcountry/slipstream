# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub:
**Security → Report a vulnerability** on this repository. Do not open a public
issue for security problems. Expect an acknowledgement within a few days.

## Scope

The app is a read-only public dashboard. The Worker serves data to
unauthenticated visitors, and the API documentation routes are disabled.
Relevant reports include injection or XSS, unintended write access to D1, and
leaked credentials. Never commit Cloudflare tokens or account secrets; the
data-sync workflow reads them from GitHub Actions secrets only.
