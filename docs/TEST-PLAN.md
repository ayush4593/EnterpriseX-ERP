# EnterpriseX integration and E2E acceptance test plan

The deterministic domain unit tests are executable via `npm test`. The cases below are acceptance scenarios for a future HTTP/browser harness; they are not claimed as passed.

## API integration scenarios
1. Health endpoint returns 200 without authentication.
2. Register a valid user; duplicate email returns 409; malformed email and short password return 400.
3. Login with correct password returns a token; wrong password returns 401.
4. Protected endpoint without token or with an expired token returns 401.
5. Public registration can only create a sales-role user; elevated role assignment is rejected.
6. Procurement role can create PO; sales role cannot.
7. PO draft can be submitted once; second submission is rejected.
8. Only authorized manager/admin can decide an approval; decision can be made once.
9. Receipt against unapproved PO fails; approved PO receipt increases stock.
10. Receipt exceeding ordered quantity fails and stock remains unchanged.
11. Sales order with sufficient stock creates an invoice and decreases stock atomically.
12. Sales order with insufficient stock fails and leaves stock/order records unchanged.
13. Payment within invoice balance succeeds; overpayment does not create a payment row.
14. Unequal journal debit/credit is rejected; balanced journal succeeds.
15. Audit log captures business mutations and reports reconcile totals.

## Browser E2E scenarios
- Login, navigate modules, logout.
- Invalid login displays safe error.
- Create vendor/product and verify lists.
- Purchase order → submit → approve → goods receipt → stock update.
- Sales order → stock deduction → invoice generation.
- Record payment and verify invoice state.
- Balanced journal success and unbalanced journal rejection.
- Responsive layout and keyboard-operable forms.

## Remaining quality gates
Run integration and browser tests only after a test database and browser harness are configured. Save raw command output under `test-results/` before marking a case PASS.
