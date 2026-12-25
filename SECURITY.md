# Security Policy

Report suspected security issues privately via GitHub Security Advisories for `mghdotco/schema-parity` or via [mghdotco.ir](https://mghdotco.ir).

## Security Controls

- Zero third-party runtime dependencies.
- `safeFetchHtml` enforces `http://`/`https://` schemes, request timeouts, and blocks private, loopback, link-local, multicast, and cloud metadata IP ranges by default (`--allow-private` overrides for local staging only).
- All HTML reports escape untrusted strings before rendering inside DOM/SVG templates.
