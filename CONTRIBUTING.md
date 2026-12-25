# Contributing to schema-parity

Contributions, matcher improvements, and edge-case HTML fixtures are welcome!

## Development

```bash
npm test
npm run demo
npm run check
```

## Guidelines

- Keep runtime dependencies at zero.
- Every new matcher or graph check should include both a passing and failing test case.
- Keep `src/index.d.ts` in sync with exported functions and return shapes.
