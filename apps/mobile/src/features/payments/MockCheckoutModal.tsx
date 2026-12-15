import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type {
  MockCheckoutInput,
  MockCheckoutResponse,
  MockPaymentSimulation,
  MockPaymentStatus,
} from "@bitego/shared";
import { checkoutMockPayment } from "@/api/reservations";
import {
  formatCheckoutAmount,
  getCheckoutKeyForAttempt,
  isCheckoutSuccessful,
} from "./mockCheckout";

// Owner: Sachira. Reusable Section 3 demo mock checkout modal shared by customer and B2B buyer flows.

export type MockCheckoutTarget = {
  listingId: string;
  title: string;
  shopName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
};

export type MockCheckoutModalProps = {
  visible: boolean;
  target: MockCheckoutTarget | null;
  onClose: () => void;
  onSuccess: (response: MockCheckoutResponse) => void;
  /** Optional override for tests. Defaults to POST /api/v1/reservations/checkout. */
  submitCheckout?: (input: MockCheckoutInput) => Promise<MockCheckoutResponse>;
};

export function MockCheckoutModal({
  visible,
  target,
  onClose,
  onSuccess,
  submitCheckout = checkoutMockPayment,
}: MockCheckoutModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [activeSimulation, setActiveSimulation] = useState<MockPaymentSimulation | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [outcomeBanner, setOutcomeBanner] = useState<{
    status: "FAILED" | "CANCELLED";
    message: string;
  } | null>(null);

  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const idempotencyKeyRef = useRef<string | null>(null);
  const lastSimulationRef = useRef<MockPaymentSimulation | null>(null);
  const lastTerminalStatusRef = useRef<MockPaymentStatus | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset attempt state whenever modal closes or switches to a different listing/quantity.
  useEffect(() => {
    idempotencyKeyRef.current = null;
    lastSimulationRef.current = null;
    lastTerminalStatusRef.current = null;
    busyRef.current = false;
    setSubmitting(false);
    setActiveSimulation(null);
    setErrorMessage(null);
    setOutcomeBanner(null);
  }, [visible, target?.listingId, target?.quantity]);

  if (!visible || !target) {
    return null;
  }

  const isFree = target.unitPrice <= 0;
  const totalAmount = target.unitPrice * target.quantity;

  const handleSubmit = async (simulation: MockPaymentSimulation) => {
    if (busyRef.current) return;
    if (isFree && simulation !== "SUCCESS") return;

    const key = getCheckoutKeyForAttempt(
      idempotencyKeyRef.current,
      lastSimulationRef.current,
      simulation,
      lastTerminalStatusRef.current,
    );

    idempotencyKeyRef.current = key;
    lastSimulationRef.current = simulation;
    busyRef.current = true;
    setSubmitting(true);
    setActiveSimulation(simulation);
    setErrorMessage(null);
    setOutcomeBanner(null);

    try {
      const response = await submitCheckout({
        listingId: target.listingId,
        quantity: target.quantity,
        idempotencyKey: key,
        simulation,
      });

      if (!mountedRef.current) return;

      const status = response.payment.status;
      lastTerminalStatusRef.current = status;

      if (isCheckoutSuccessful(status)) {
        busyRef.current = false;
        setSubmitting(false);
        setActiveSimulation(null);
        onSuccess(response);
        return;
      }

      if (status === "FAILED") {
        setOutcomeBanner({
          status: "FAILED",
          message:
            "Simulated payment failed. No food was reserved and no stock was taken. You can try again.",
        });
      } else if (status === "CANCELLED") {
        setOutcomeBanner({
          status: "CANCELLED",
          message:
            "Simulated payment was cancelled. No reservation was created. You can try again or close.",
        });
      } else {
        setErrorMessage(`Unexpected payment status: ${status}`);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      // Preserve idempotencyKeyRef + lastTerminalStatusRef=null so retrying the same action replays safely.
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Unable to reach the checkout server. Please try again.";
      setErrorMessage(msg);
    } finally {
      if (mountedRef.current) {
        busyRef.current = false;
        setSubmitting(false);
        setActiveSimulation(null);
      }
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (!submitting) onClose();
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.demoBadge}>
              <Text style={styles.demoBadgeText}>
                DEMO CHECKOUT • NO REAL PAYMENT
              </Text>
            </View>

            <Text style={styles.heading}>
              {isFree ? "Confirm Free Order" : "Mock Payment Checkout"}
            </Text>
            <Text style={styles.subheading}>
              {isFree
                ? "This surplus listing is free. No payment is required."
                : "This is a demo payment simulator for BiteGo. No card details or real money are used."}
            </Text>

            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Item</Text>
                <Text style={styles.summaryValue} numberOfLines={2}>
                  {target.title}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Shop</Text>
                <Text style={styles.summaryValue} numberOfLines={1}>
                  {target.shopName}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Quantity</Text>
                <Text style={styles.summaryValue}>
                  {target.quantity} {target.unit.toLowerCase()}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Unit price</Text>
                <Text style={styles.summaryValue}>
                  {formatCheckoutAmount(target.unitPrice)}
                </Text>
              </View>
              <View style={[styles.summaryRow, styles.totalRow]}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>
                  {formatCheckoutAmount(totalAmount)}
                </Text>
              </View>
            </View>

            {outcomeBanner ? (
              <View
                style={[
                  styles.noticeBox,
                  outcomeBanner.status === "FAILED"
                    ? styles.errorBox
                    : styles.warningBox,
                ]}
              >
                <Text
                  style={[
                    styles.noticeTitle,
                    outcomeBanner.status === "FAILED"
                      ? styles.errorText
                      : styles.warningText,
                  ]}
                >
                  {outcomeBanner.status === "FAILED"
                    ? "Payment Failed (Demo)"
                    : "Payment Cancelled (Demo)"}
                </Text>
                <Text style={styles.noticeBody}>{outcomeBanner.message}</Text>
              </View>
            ) : null}

            {errorMessage ? (
              <View style={[styles.noticeBox, styles.errorBox]}>
                <Text style={[styles.noticeTitle, styles.errorText]}>
                  Checkout Error
                </Text>
                <Text style={styles.noticeBody}>{errorMessage}</Text>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: submitting, busy: submitting && activeSimulation === "SUCCESS" }}
              disabled={submitting}
              onPress={() => void handleSubmit("SUCCESS")}
              style={[
                styles.primaryButton,
                submitting && styles.disabledButton,
              ]}
            >
              {submitting && activeSimulation === "SUCCESS" ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {isFree
                    ? "Confirm Free Order"
                    : `Pay ${formatCheckoutAmount(totalAmount)} (Simulate Success)`}
                </Text>
              )}
            </Pressable>

            {!isFree ? (
              <View style={styles.demoActionsGroup}>
                <Text style={styles.demoActionsLabel}>
                  Demo outcome controls
                </Text>
                <View style={styles.secondaryRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: submitting, busy: submitting && activeSimulation === "FAILURE" }}
                    disabled={submitting}
                    onPress={() => void handleSubmit("FAILURE")}
                    style={[
                      styles.secondaryButton,
                      styles.failureButton,
                      submitting && styles.disabledButton,
                    ]}
                  >
                    {submitting && activeSimulation === "FAILURE" ? (
                      <ActivityIndicator color="#B71C1C" size="small" />
                    ) : (
                      <Text style={styles.failureButtonText}>
                        Simulate Failure
                      </Text>
                    )}
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: submitting, busy: submitting && activeSimulation === "CANCEL" }}
                    disabled={submitting}
                    onPress={() => void handleSubmit("CANCEL")}
                    style={[
                      styles.secondaryButton,
                      styles.cancelSimButton,
                      submitting && styles.disabledButton,
                    ]}
                  >
                    {submitting && activeSimulation === "CANCEL" ? (
                      <ActivityIndicator color="#7A5200" size="small" />
                    ) : (
                      <Text style={styles.cancelSimButtonText}>
                        Simulate Cancel
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>Cancel & Go Back</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(41, 35, 31, 0.52)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFF9F1",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
    maxHeight: "88%",
  },
  demoBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#FFF0E5",
    borderWidth: 1,
    borderColor: "#F47B35",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  demoBadgeText: {
    color: "#C45112",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  heading: {
    fontSize: 21,
    fontWeight: "800",
    color: "#29231F",
  },
  subheading: {
    fontSize: 13.5,
    color: "#6F655E",
    lineHeight: 19,
    marginTop: 4,
    marginBottom: 14,
  },
  summaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#F0E5DA",
    padding: 14,
    gap: 10,
    marginBottom: 14,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  summaryLabel: {
    fontSize: 13,
    color: "#8B8179",
    fontWeight: "600",
  },
  summaryValue: {
    fontSize: 13.5,
    color: "#29231F",
    fontWeight: "700",
    flex: 1,
    textAlign: "right",
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: "#F0E5DA",
    paddingTop: 10,
    marginTop: 2,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: "800",
    color: "#29231F",
  },
  totalValue: {
    fontSize: 18,
    fontWeight: "800",
    color: "#E65100",
  },
  noticeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
    gap: 4,
  },
  errorBox: {
    backgroundColor: "#FDECEA",
    borderColor: "#F5C2C0",
  },
  warningBox: {
    backgroundColor: "#FFF8E1",
    borderColor: "#FFE082",
  },
  noticeTitle: {
    fontSize: 13.5,
    fontWeight: "800",
  },
  errorText: {
    color: "#B71C1C",
  },
  warningText: {
    color: "#7A5200",
  },
  noticeBody: {
    fontSize: 13,
    color: "#4E3E36",
    lineHeight: 18,
  },
  primaryButton: {
    backgroundColor: "#F47B35",
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.6,
  },
  demoActionsGroup: {
    marginTop: 14,
    gap: 8,
  },
  demoActionsLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#8B8179",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  secondaryRow: {
    flexDirection: "row",
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 42,
  },
  failureButton: {
    backgroundColor: "#FFF5F5",
    borderColor: "#F5C2C0",
  },
  failureButtonText: {
    color: "#B71C1C",
    fontSize: 13,
    fontWeight: "700",
  },
  cancelSimButton: {
    backgroundColor: "#FFFBF0",
    borderColor: "#FFE082",
  },
  cancelSimButtonText: {
    color: "#7A5200",
    fontSize: 13,
    fontWeight: "700",
  },
  closeButton: {
    marginTop: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  closeButtonText: {
    color: "#6F655E",
    fontSize: 14,
    fontWeight: "700",
  },
});

