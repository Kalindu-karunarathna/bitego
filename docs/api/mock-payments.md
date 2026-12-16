# Mock payment: data and checkout contract

## Delivery status

All 5 development sections are implemented in code and covered by automated unit
and flow regression tests:

1. **Data & contracts (Section 1):** Prisma `MockPayment` model, additive SQL
   migration with `CHECK` constraints & RLS, `@bitego/shared` Zod schemas/types,
   and shared contract tests (`reservations.test.mjs`).
2. **Server checkout API (Section 2):** `POST /api/v1/reservations/checkout`
   (`mock-checkout.service.ts`, `reservations/checkout/route.ts`) with ownership/B2B
   eligibility checks, transactional stock/reservation/payment writes, idempotency
   replay/conflict handling, and post-commit notifications.
3. **Mobile checkout UI (Section 3):** Reusable `MockCheckoutModal.tsx` and
   `mockCheckout.ts` wired into customer (`discover/[listingId].tsx`) and B2B
   (`(business)/buy/index.tsx`) purchasing flows.
4. **History & cancellation refunds (Section 4):** Reservation history exposes
   payment badges (`Paid (Demo)`, `Refunded (Demo)`, `Free order`, `Cash on pickup`),
   and buyer/seller/admin reservation cancellations atomically transition linked
   `SUCCEEDED` demo payments to `REFUNDED` with refund-aware notifications.
5. **Verification (Section 5):** Automated end-to-end flow, concurrency, rollback,
   and failure-recovery tests (`mock-checkout.flow.test.mjs`), schema validation,
   and workspace typechecks.

Existing cash-on-pickup reservations remain valid without a payment record. The
migration has not been applied to the shared Supabase database yet; apply it with
the schema owner before running live end-to-end QA.

## Storage and invariants

`MockPayment` maps to `mock_payments`. Each row is one completed demo checkout
attempt, scoped to the authenticated buyer. Failed and cancelled attempts have
no reservation; a successful or free checkout has exactly one linked reservation.
The unique reservation link prevents multiple payments for one reservation.
Existing reservation statuses retain their pickup lifecycle meaning.

| Payment status | Simulation | Amount | Reservation link |
| --- | --- | --- | --- |
| SUCCEEDED | SUCCESS | Positive | Required |
| FAILED | FAILURE | Positive | None |
| CANCELLED | CANCEL | Positive | None |
| NOT_REQUIRED | SUCCESS | Zero | Required |
| REFUNDED | SUCCESS (original attempt) | Original positive amount | Retained |

These synchronous demo outcomes do not need a pending state. Later asynchronous
payment providers would need a separate lifecycle design. A refund changes the
original successful payment status; it must not erase the original amount,
simulation, or reservation link. Refund policy for expiry/no-shows is not yet
implemented or implied by this schema.

- `quantity` must be a positive PostgreSQL integer.
- `unitPrice` and `amount` are immutable server-priced snapshots. Amount equals unit price multiplied by quantity.
- Money uses `Decimal(10,2)` in PostgreSQL and canonical two-decimal strings in JSON (`"0.00"` through `"99999999.99"`). Use Prisma Decimal for server arithmetic and `.toFixed(2)` for serialization. Reject totals exceeding the storage range before writing.
- Currency is currently LKR; every record has `isMock: true`.
- No card details, credentials, external gateway, or real money are involved.
- SQL CHECK constraints enforce totals, free-order status, demo currency/flag, simulation/status consistency, and whether a reservation link is required.
- Foreign keys restrict deletion of referenced buyers, listings, and reservations to preserve payment history.
- Section 2 must also verify that the linked reservation has the same buyer, listing, quantity, unit price, and total. Foreign keys alone do not enforce those cross-row values.

The new table enables row-level security without client policies, following the
existing backend-only Supabase pattern. Checkout must use the authenticated server
API and its existing database access; mobile clients must not write payment rows
directly. The server must authorize payment reads by buyer ownership as well.

## Checkout API (Section 2)

`POST /api/v1/reservations/checkout`

Validate the request with `mockCheckoutSchema` exported by `@bitego/shared`:

```json
{
  "listingId": "11111111-1111-4111-8111-111111111111",
  "quantity": 2,
  "idempotencyKey": "22222222-2222-4222-8222-222222222222",
  "simulation": "SUCCESS"
}
```

`simulation` is explicitly `SUCCESS`, `FAILURE`, or `CANCEL`. For a free listing,
use `SUCCESS`; the server derives `NOT_REQUIRED` from its price. Reject FAILURE or
CANCEL for a free order before recording an attempt. Closing the screen before
submitting does not create an attempt. Amount, currency, buyer, payment status,
and card fields are rejected in the request.

The server derives the buyer from authentication, checks active account/business,
listing audience, B2B restrictions, ownership, pickup deadline, quantity, and price.
Enable mock checkout explicitly in a demo environment; never expose a user-selected
success outcome as a real payment option. The existing reservation endpoint must
be reviewed in Section 2 so paid demo checkout cannot be bypassed through another
purchasing entry point. Preserve intentional cash-on-pickup behavior explicitly
where the final product flow still allows it.

Return `mockCheckoutResponseSchema` inside the existing `{ "data": ... } API
envelope. A successful example:

```json
{
  "data": {
    "payment": {
      "id": "33333333-3333-4333-8333-333333333333",
      "buyerId": "44444444-4444-4444-8444-444444444444",
      "listingId": "11111111-1111-4111-8111-111111111111",
      "reservationId": "55555555-5555-4555-8555-555555555555",
      "idempotencyKey": "22222222-2222-4222-8222-222222222222",
      "quantity": 2,
      "unitPrice": "125.50",
      "amount": "251.00",
      "currency": "LKR",
      "isMock": true,
      "simulation": "SUCCESS",
      "status": "SUCCEEDED",
      "createdAt": "2026-11-13T06:00:00.000Z",
      "updatedAt": "2026-11-13T06:00:00.000Z"
    },
    "replayed": false
  }
}
```

Use HTTP 201 for a newly recorded attempt, including a simulated failure or
cancellation, and HTTP 200 with `replayed: true` for an existing attempt. The UI
must read payment status; an HTTP success alone does not mean payment succeeded.
Validation, authentication, stock/eligibility, and database failures use the
existing API error envelope and must not be disguised as simulated payment failures.
Fetch pickup details using the linked reservation ID after a successful/free result.

## Retry and transaction rules for Section 2

1. Generate a UUID retry key once when submitting a new attempt. Keep the same key and payload across double taps, timeouts, and network retries.
2. Authenticate, then look up the unique `(buyerId, idempotencyKey)` before evaluating mutable listing stock/price. Return the persisted outcome for the same listing, quantity, and simulation; never charge or decrement stock again. After a later refund, replay returns the current REFUNDED record.
3. Reject reuse of the same buyer/key with different listing, quantity, or simulation as HTTP 409. Do not accept a price from the client or use a new listing price to overwrite an existing attempt.
4. A deliberate new attempt after a simulated failure/cancellation gets a new key. Keep the old row for history. Never reuse another buyer's result.
5. For SUCCESS, create the reservation, decrement stock, and create SUCCEEDED/NOT_REQUIRED payment in one database transaction. Any failure rolls everything back. For FAILURE/CANCEL, record only the attempt; stock and reservations stay unchanged.
6. Handle concurrent duplicate keys with the unique constraint plus transaction/reload logic. Also retain existing active-reservation and stock guards. The unique key alone does not implement retry handling.
7. Send confirmation notifications only after a newly committed successful/free reservation. Replays must not produce duplicate notifications. Cancellation/refund integration follows in Section 4.

## Validation and migration handoff

Run from the repository root:

```powershell
npm test -w @bitego/shared
node --test apps/web/src/server/modules/payments/mock-checkout.service.test.mjs apps/web/src/server/modules/payments/mock-refund.service.test.mjs apps/web/src/server/modules/payments/mock-checkout.flow.test.mjs
node --test apps/mobile/src/features/payments/mockCheckout.test.mjs
node node_modules/prisma/build/index.js validate --schema apps/web/prisma/schema.prisma
npm run db:generate -w @bitego/web
npm exec -w @bitego/web -- tsc --noEmit --incremental false
npm exec -w @bitego/mobile -- tsc --noEmit --incremental false
```

### Live PostgreSQL & App Manual QA Checklist (after applying migration)
1. Apply `20261113120000_add_mock_payments` on a test database and confirm SQL `CHECK` constraints reject mismatched totals, free-order refunds, or non-LKR/non-mock rows, and that anon/authenticated Supabase client roles have no direct table access (RLS).
2. **Customer paid checkout:** Reserve via `MockCheckoutModal` → **Simulate Success** → verify stock drops, pickup code displays, reservation card shows `Paid (Demo)`, and both buyer & seller receive notifications.
3. **Customer free checkout:** Reserve a `0.00` listing → verify only **Confirm Free Order** appears → status `NOT_REQUIRED` → reservation card shows `Free order`.
4. **Simulated failure/cancel recovery:** Trigger **Simulate Failure** then **Simulate Cancel** → verify stock stays unchanged, no reservation/notification is created, and retrying with **Simulate Success** works.
5. **Cancellation & refund:** Cancel a `Paid (Demo)` reservation (as buyer, seller, or admin) → verify stock restores, reservation card updates to `Refunded (Demo)`, and buyer receives the demo refund notification.
6. **B2B checkout:** Sign in as an approved `BUSINESS` buyer, purchase a `SUITABLE` listing via `(business)/buy`, and confirm checkout + refund flow.

Migration: `apps/web/prisma/migrations/20261113120000_add_mock_payments/migration.sql`.
It adds the new table/enums/indexes/constraints and RLS without rewriting existing
reservation rows. Keep the handwritten CHECK constraints and RLS in future migrations.
Schema validation and contract tests do not prove SQL execution, RLS behavior, or
transactional checkout correctness. Before deployment, apply the migration to an
isolated test database with the existing migrations, verify constraints and access
using the actual server role, then run Section 2 integration tests. Apply to the
shared database only as a separate coordinated deployment with the schema owner.
