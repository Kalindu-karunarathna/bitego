-- CreateEnum
CREATE TYPE "mock_payment_status" AS ENUM ('SUCCEEDED', 'FAILED', 'CANCELLED', 'NOT_REQUIRED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "mock_payment_simulation" AS ENUM ('SUCCESS', 'FAILURE', 'CANCEL');

-- CreateTable
CREATE TABLE "mock_payments" (
    "id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "reservation_id" UUID,
    "idempotency_key" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'LKR',
    "is_mock" BOOLEAN NOT NULL DEFAULT true,
    "simulation" "mock_payment_simulation" NOT NULL,
    "status" "mock_payment_status" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "mock_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mock_payments_reservation_id_key" ON "mock_payments"("reservation_id");

-- CreateIndex
CREATE INDEX "mock_payments_buyer_id_created_at_idx" ON "mock_payments"("buyer_id", "created_at");

-- CreateIndex
CREATE INDEX "mock_payments_listing_id_idx" ON "mock_payments"("listing_id");

-- CreateIndex
CREATE UNIQUE INDEX "mock_payments_buyer_id_idempotency_key_key" ON "mock_payments"("buyer_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "mock_payments" ADD CONSTRAINT "mock_payments_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mock_payments" ADD CONSTRAINT "mock_payments_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "food_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mock_payments" ADD CONSTRAINT "mock_payments_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma cannot express these checks. Keep them when generating later migrations.
ALTER TABLE "mock_payments"
  ADD CONSTRAINT "mock_payments_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "mock_payments_amounts_valid" CHECK (
    "unit_price" >= 0 AND "amount" >= 0 AND "amount" = "unit_price" * "quantity"
  ),
  ADD CONSTRAINT "mock_payments_currency_lkr" CHECK ("currency" = 'LKR'),
  ADD CONSTRAINT "mock_payments_demo_only" CHECK ("is_mock" = true),
  ADD CONSTRAINT "mock_payments_free_status" CHECK (
    ("status" = 'NOT_REQUIRED') = ("amount" = 0)
  ),
  ADD CONSTRAINT "mock_payments_reservation_link" CHECK (
    ("status" IN ('SUCCEEDED', 'NOT_REQUIRED', 'REFUNDED')) = ("reservation_id" IS NOT NULL)
  ),
  ADD CONSTRAINT "mock_payments_simulation_status" CHECK (
    ("simulation" = 'SUCCESS' AND "status" IN ('SUCCEEDED', 'NOT_REQUIRED', 'REFUNDED')) OR
    ("simulation" = 'FAILURE' AND "status" = 'FAILED') OR
    ("simulation" = 'CANCEL' AND "status" = 'CANCELLED')
  );

-- Match the existing Supabase backend-only access model. No client policies.
ALTER TABLE "mock_payments" ENABLE ROW LEVEL SECURITY;
