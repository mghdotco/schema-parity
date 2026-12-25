# Changelog

## v1.0.0 — 2026-12-25

Initial release of **schema-parity**.

- Visibility-aware HTML parser distinguishing visible rendered text from `display:none`, `visibility:hidden`, `opacity:0`, `hidden`, `aria-hidden="true"`, and `sr-only` DOM subtrees.
- Claim-by-claim parity matchers for `headline`/`name`, `description`, `author`, ISO/human dates + `<time datetime>`, currency + numeric prices, `aggregateRating`, `FAQPage`, `BreadcrumbList`, `telephone`, and `address`.
- `@graph` & `@id` entity integrity analyzer catching dangling `@id` references, conflicting duplicate `@id` types, disconnected orphan nodes, brand naming drift (`og:site_name`), invalid `sameAs`, and date inversions.
- Interactive zero-CDN HTML report with inline SVG entity graph and side-by-side parity matrix.
- Snapshot baseline builder and `diff` CI regression gate, plus SARIF v2.1.0, GitHub Actions annotations, Markdown, JSON, and text formatters.
- Built-in SSRF-safe URL fetcher and offline `demo` command.
