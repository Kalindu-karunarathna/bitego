import { mockCheckoutSchema } from "@bitego/shared";
import { ok, parseBody, route } from "@/lib/http";
import { requireBuyer } from "@/server/modules/buyer/buyer-auth";
import { processMockCheckout } from "@/server/modules/payments/mock-checkout.service";

// Owner: Sachira. POST /api/v1/reservations/checkout
// Demo mock payment checkout with idempotency replay and atomic reservation creation.
export const POST = route(async (req) => {
  const { user } = await requireBuyer(req);
  const input = await parseBody(req, mockCheckoutSchema);
  const result = await processMockCheckout(input, user);

  const response = ok(result, result.replayed ? 200 : 201);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});

