# Test execution report

Date: 2026-12-17  
Runtime: Node.js 22.16.0  

## Executed

| Check | Result |
|---|---|
| `node --check src/server.js` | PASS |
| `node --check src/domain.js` | PASS |
| `node --check public/app.js` | PASS |
| `node --test tests/*.test.js` | PASS — 9 tests, 0 failures |

## Unit test coverage

1. Balanced journal success.
2. Unbalanced, zero and invalid journal rejection.
3. Partial and exact invoice payment calculations.
4. Payment overrun and zero payment rejection.
5. Available-stock validation.
6. Partial and exact purchase receipt.
7. Over-receipt and invalid receipt rejection.
8. Tax rounding.
9. Tax rate and taxable amount boundaries.

## Not executed / not represented as passing

- Express HTTP integration tests: require dependency installation and a test database.
- Browser Playwright E2E tests: not executed.
- FastAPI pytest suite: not executed.
- PostgreSQL/Redis/Docker/deployment checks: not implemented in this local no-Docker edition.

Use `docs/TEST-PLAN.md` as the remaining acceptance checklist. This report intentionally distinguishes executed tests from planned tests.
