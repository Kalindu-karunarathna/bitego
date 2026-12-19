
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Screen, Loading, Spacer } from "@/components/ui";
import { BusinessLocationMap } from "@/features/notifications/BusinessLocationMap";
import {
  cancelBuyerReservation,
  getBuyerReservations,
  type Reservation,
} from "@/api/reservations";
import {
  createBuyerReview,
  getBuyerReviewedReservationIds,
} from "@/api/reviews";

const COLORS = {
  background: "#F3E9E0",
  card: "#FFFFFF",
  primary: "#D45100",
  primaryLight: "#FFF0E5",
  text: "#201A16",
  muted: "#8B8179",
  border: "#E9DED5",
  green: "#267A43",
  greenLight: "#FFF0CF",
  red: "#C43D32",
  blue: "#2865B0",
  star: "#E5A000",
};

const TABS = [
  { label: "Upcoming", value: "UPCOMING" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Cancelled", value: "CANCELLED" },
  { label: "No-show", value: "NO_SHOW" },
] as const;

type TabValue = (typeof TABS)[number]["value"];

type BusinessWithCoordinates = Reservation["listing"]["business"] & {
  latitude?: number | string | null;
  longitude?: number | string | null;
};

function formatPrice(value: string | number) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return "Not available";
  }

  if (amount === 0) {
    return "FREE";
  }

  return `Rs. ${amount.toFixed(2)}`;
}

function formatTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleTimeString("en-LK", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleString("en-LK", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getPickupTime(reservation: Reservation) {
  return `${formatTime(
    reservation.listing.pickupStart,
  )} – ${formatTime(reservation.listing.pickupEnd)}`;
}

function getStatusLabel(status: string) {
  switch (status) {
    case "CONFIRMED":
      return "READY FOR PICKUP";
    case "PICKED_UP":
      return "COMPLETED";
    case "CANCELLED":
      return "CANCELLED";
    case "EXPIRED":
    case "NO_SHOW":
      return "NO-SHOW";
    default:
      return status.replace(/_/g, " ");
  }
}

function getStatusColor(status: string) {
  switch (status) {
    case "CONFIRMED":
      return COLORS.green;
    case "PICKED_UP":
      return COLORS.blue;
    case "CANCELLED":
      return COLORS.red;
    default:
      return COLORS.muted;
  }
}

function getStatusBackground(status: string) {
  switch (status) {
    case "CONFIRMED":
      return COLORS.greenLight;
    case "PICKED_UP":
      return "#E8F0FF";
    case "CANCELLED":
      return "#FCEAE8";
    default:
      return "#F1ECE8";
  }
}

function belongsToTab(
  reservation: Reservation,
  tab: TabValue,
) {
  switch (tab) {
    case "UPCOMING":
      return reservation.status === "CONFIRMED";

    case "COMPLETED":
      return reservation.status === "PICKED_UP";

    case "CANCELLED":
      return reservation.status === "CANCELLED";

    case "NO_SHOW":
      return (
        reservation.status === "EXPIRED" ||
        reservation.status === "NO_SHOW"
      );
  }
}

function getCancellationTimestamp(reservation: Reservation) {
  const record = reservation as Reservation & {
    cancelledAt?: string | null;
    updatedAt?: string | null;
    createdAt?: string | null;
  };

  const value =
    record.cancelledAt ??
    record.updatedAt ??
    record.createdAt;

  if (!value) {
    return 0;
  }

  const timestamp = new Date(value).getTime();

  return Number.isFinite(timestamp) ? timestamp : 0;
}

function getEmptyTitle(tab: TabValue) {
  switch (tab) {
    case "UPCOMING":
      return "No upcoming reservations";
    case "COMPLETED":
      return "No completed reservations";
    case "CANCELLED":
      return "No cancelled reservations";
    case "NO_SHOW":
      return "No no-show reservations";
  }
}

function getEmptyDescription(tab: TabValue) {
  switch (tab) {
    case "UPCOMING":
      return "Your confirmed reservations waiting for pickup will appear here.";
    case "COMPLETED":
      return "Your successfully picked-up reservations will appear here.";
    case "CANCELLED":
      return "Your cancelled reservations will appear here.";
    case "NO_SHOW":
      return "Reservations marked as not picked up within the pickup window will appear here.";
  }
}

function getBusinessCoordinates(
  business: Reservation["listing"]["business"],
) {
  const location = business as BusinessWithCoordinates;

  const hasLatitude =
    location.latitude !== null &&
    location.latitude !== undefined &&
    String(location.latitude).trim() !== "";

  const hasLongitude =
    location.longitude !== null &&
    location.longitude !== undefined &&
    String(location.longitude).trim() !== "";

  const latitude = hasLatitude
    ? Number(location.latitude)
    : NaN;

  const longitude = hasLongitude
    ? Number(location.longitude)
    : NaN;

  const hasCoordinates =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

  return {
    latitude,
    longitude,
    hasCoordinates,
  };
}

export default function ReservationsScreen() {
  const [reservations, setReservations] = useState<Reservation[]>([]);

  const [reviewedReservationIds, setReviewedReservationIds] =
    useState<string[]>([]);

  const [activeTab, setActiveTab] =
    useState<TabValue>("UPCOMING");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cancellingId, setCancellingId] =
    useState<string | null>(null);

  // Review state
  const [reviewReservation, setReviewReservation] =
    useState<Reservation | null>(null);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Pickup details state
  const [pickupDetailsReservation, setPickupDetailsReservation] =
    useState<Reservation | null>(null);

  // Load buyer reservations
  const loadReservations = useCallback(
    async (showLoading = true) => {
      if (showLoading) {
        setLoading(true);
      }

      setError(null);

      try {
        const result = await getBuyerReservations();
        setReservations(result);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load reservations.",
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // Load reservation IDs that already have reviews
  const loadReviewedReservationIds = useCallback(async () => {
    try {
      const ids = await getBuyerReviewedReservationIds();
      setReviewedReservationIds(ids);
    } catch (err) {
      console.warn(
        "Unable to load reviewed reservations:",
        err,
      );
    }
  }, []);

  // Load reservations and review status when screen opens
  useEffect(() => {
    void loadReservations();
    void loadReviewedReservationIds();
  }, [loadReservations, loadReviewedReservationIds]);

  // Filter and sort reservations for the selected tab.
  // Display only the latest five reservations in each tab.
  const filteredReservations = useMemo(() => {
    const filtered = reservations.filter((reservation) =>
      belongsToTab(reservation, activeTab),
    );

    if (activeTab === "CANCELLED") {
      filtered.sort(
        (a, b) =>
          getCancellationTimestamp(b) -
          getCancellationTimestamp(a),
      );
    } else {
      filtered.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime(),
      );
    }

    return filtered.slice(0, 5);
  }, [reservations, activeTab]);

  // Cancel reservation
  const confirmCancellation = async (
    reservation: Reservation,
  ) => {
    setCancellingId(reservation.id);
    setError(null);

    try {
      await cancelBuyerReservation(reservation.id);

      await loadReservations(false);

      Alert.alert(
        "Reservation cancelled",
        "Your reservation has been cancelled successfully.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to cancel this reservation.",
      );
    } finally {
      setCancellingId(null);
    }
  };

  // Submit buyer review
  const handleSubmitReview = async () => {
    if (!reviewReservation || submittingReview) {
      return;
    }

    if (reviewComment.trim().length > 1000) {
      Alert.alert(
        "Comment too long",
        "Your review comment cannot exceed 1000 characters.",
      );
      return;
    }

    setSubmittingReview(true);

    try {
      const submittedReservationId = reviewReservation.id;

      await createBuyerReview({
        reservationId: submittedReservationId,
        rating: reviewRating,
        comment: reviewComment.trim() || undefined,
      });

      // Immediately mark this reservation as reviewed.
      setReviewedReservationIds((previousIds) =>
        previousIds.includes(submittedReservationId)
          ? previousIds
          : [...previousIds, submittedReservationId],
      );

      Alert.alert(
        "Review submitted",
        "Thank you for sharing your experience!",
      );

      setReviewReservation(null);
      setReviewRating(5);
      setReviewComment("");
    } catch (err) {
      Alert.alert(
        "Unable to submit review",
        err instanceof Error
          ? err.message
          : "Please try again.",
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  // Show pickup details
  const handlePickupDetails = (reservation: Reservation) => {
    setPickupDetailsReservation(reservation);
  };

  if (loading && reservations.length === 0) {
    return (
      <Screen centered>
        <Loading label="Loading your reservations..." />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>My reservations</Text>

          <Text style={styles.subtitle}>
            Keep track of every reserved pickup.
          </Text>
        </View>

        <Spacer size={12} />

        {/* Status tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.value;

            return (
              <Pressable
                key={tab.value}
                onPress={() => setActiveTab(tab.value)}
                style={[
                  styles.tab,
                  selected && styles.activeTab,
                ]}
              >
                <Text
                  style={[
                    styles.tabText,
                    selected && styles.activeTabText,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Error message */}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>

            <Pressable
              onPress={() => void loadReservations()}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Reservation cards */}
        {filteredReservations.length === 0 && !error ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {getEmptyTitle(activeTab)}
            </Text>

            <Text style={styles.emptyDescription}>
              {getEmptyDescription(activeTab)}
            </Text>

            <Pressable
              onPress={() => void loadReservations()}
              style={styles.refreshButton}
            >
              <Text style={styles.refreshText}>Refresh</Text>
            </Pressable>
          </View>
        ) : (
          filteredReservations.map((reservation) => {
            const listing = reservation.listing;

            const image =
              listing.images.find((item) => item.isPrimary) ??
              listing.images[0];

            const status = reservation.status;
            const isCancelling =
              cancellingId === reservation.id;

            const hasReviewed =
              reviewedReservationIds.includes(reservation.id);

            return (
              <View key={reservation.id} style={styles.card}>
                {/* Food information */}
                <View style={styles.foodRow}>
                  {image?.imageUrl ? (
                    <Image
                      source={{ uri: image.imageUrl }}
                      style={styles.foodImage}
                    />
                  ) : (
                    <View
                      style={[
                        styles.foodImage,
                        styles.imagePlaceholder,
                      ]}
                    >
                      <Text style={styles.placeholderText}>
                        Food
                      </Text>
                    </View>
                  )}

                  <View style={styles.foodInfo}>
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor:
                            getStatusBackground(status),
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor:
                              getStatusColor(status),
                          },
                        ]}
                      />

                      <Text
                        style={[
                          styles.statusText,
                          {
                            color: getStatusColor(status),
                          },
                        ]}
                      >
                        {getStatusLabel(status)}
                      </Text>
                    </View>

                    <Text
                      style={styles.foodTitle}
                      numberOfLines={2}
                    >
                      {listing.title}
                    </Text>

                    <Text
                      style={styles.shopName}
                      numberOfLines={1}
                    >
                      {listing.business.name}
                    </Text>
                  </View>
                </View>

                {/* Reservation summary */}
                <View style={styles.summaryRow}>
                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>
                      Quantity
                    </Text>

                    <Text style={styles.summaryValue}>
                      {reservation.quantity}{" "}
                      {reservation.quantity === 1
                        ? listing.unit
                        : `${listing.unit}s`}
                    </Text>
                  </View>

                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>
                      Price
                    </Text>

                    <Text
                      style={[
                        styles.summaryValue,
                        Number(reservation.totalPrice) === 0 &&
                          styles.freePrice,
                      ]}
                    >
                      {formatPrice(reservation.totalPrice)}
                    </Text>
                  </View>

                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>
                      Pickup
                    </Text>

                    <Text style={styles.summaryValue}>
                      {getPickupTime(reservation)}
                    </Text>
                  </View>
                </View>

                {/* Pickup details */}
                <Pressable
                  style={[
                    styles.detailsButton,
                    isCancelling && styles.disabledButton,
                  ]}
                  disabled={isCancelling}
                  onPress={() =>
                    handlePickupDetails(reservation)
                  }
                >
                  <Text style={styles.detailsButtonText}>
                    {isCancelling
                      ? "Cancelling..."
                      : "Pickup details"}
                  </Text>
                </Pressable>

                {/* Review button - completed reservations only */}
                {reservation.status === "PICKED_UP" &&
                !hasReviewed ? (
                  <Pressable
                    style={styles.reviewButton}
                    onPress={() => {
                      setReviewReservation(reservation);
                      setReviewRating(5);
                      setReviewComment("");
                    }}
                  >
                    <Text style={styles.reviewButtonText}>
                      ★ Rate this food
                    </Text>
                  </Pressable>
                ) : reservation.status === "PICKED_UP" &&
                  hasReviewed ? (
                  <View style={styles.reviewedBadge}>
                    <Text style={styles.reviewedBadgeText}>
                      ✓ Review submitted
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        {/* Pickup details modal */}
        <Modal
          visible={pickupDetailsReservation !== null}
          transparent
          animationType="slide"
          onRequestClose={() =>
            setPickupDetailsReservation(null)
          }
        >
          <View style={styles.modalOverlay}>
            <View style={styles.pickupModal}>
              <ScrollView showsVerticalScrollIndicator={false}>
                {pickupDetailsReservation
                  ? (() => {
                      const reservation = pickupDetailsReservation;
                      const listing = reservation.listing;
                      const business = listing.business;

                      const address = [
                        business.addressLine,
                        business.city,
                        business.district,
                      ]
                        .filter(Boolean)
                        .join(", ");

                      const {
                        latitude,
                        longitude,
                        hasCoordinates,
                      } = getBusinessCoordinates(business);

                      const canCancel =
                        reservation.status === "CONFIRMED" &&
                        new Date(listing.pickupEnd).getTime() >
                          Date.now();

                      const canShowPickupMap =
                        reservation.status === "CONFIRMED" &&
                        new Date(listing.pickupEnd).getTime() >
                          Date.now();

                      const pickupCodeInvalid =
                        reservation.status === "CANCELLED" ||
                        reservation.status === "EXPIRED" ||
                        reservation.status === "NO_SHOW";

                      return (
                        <>
                          <Text style={styles.modalTitle}>
                            Pickup details
                          </Text>

                          <Text style={styles.modalFoodTitle}>
                            {listing.title}
                          </Text>

                          <Text style={styles.modalShopName}>
                            {business.name}
                          </Text>

                          <View style={styles.pickupInfo}>
                            <Text style={styles.pickupInfoText}>
                              Pickup: {getPickupTime(reservation)}
                            </Text>

                            <Text style={styles.pickupInfoText}>
                              Date: {formatDate(listing.pickupStart)}
                            </Text>

                            <Text style={styles.pickupInfoText}>
                              Quantity: {reservation.quantity}{" "}
                              {listing.unit}
                            </Text>

                            <Text style={styles.pickupInfoText}>
                              Total: {formatPrice(reservation.totalPrice)}
                            </Text>

                            <Text style={styles.pickupCode}>
                              Pickup code:{" "}
                              {pickupCodeInvalid
                                ? "Invalidated"
                                : reservation.pickupCode}
                            </Text>

                            <Text style={styles.pickupInfoText}>
                              Location: {address || "Not available"}
                            </Text>

                            {business.contactNo ? (
                              <Text style={styles.pickupInfoText}>
                                Contact: {business.contactNo}
                              </Text>
                            ) : null}

                            {listing.pickupNote ? (
                              <Text style={styles.pickupInfoText}>
                                Note: {listing.pickupNote}
                              </Text>
                            ) : null}
                          </View>

                          <Text style={styles.mapHeading}>
                            Pickup location
                          </Text>

                          {!hasCoordinates ? (
                            <Text style={styles.locationUnavailable}>
                              Map directions are unavailable because GPS
                              coordinates have not been provided for this shop.
                            </Text>
                          ) : canShowPickupMap ? (
                            <BusinessLocationMap
                              reservationId={reservation.id}
                              name={business.name}
                              address={address}
                              latitude={latitude}
                              longitude={longitude}
                              height={210}
                            />
                          ) : (
                            <Text style={styles.locationUnavailable}>
                              Driving directions are available while your
                              reservation is confirmed and the pickup window is open.
                            </Text>
                          )}

                          {canCancel ? (
                            <Pressable
                              style={styles.cancelReservationButton}
                              onPress={() => {
                                Alert.alert(
                                  "Cancel reservation?",
                                  "Are you sure you want to cancel this reservation?",
                                  [
                                    {
                                      text: "Keep it",
                                      style: "cancel",
                                    },
                                    {
                                      text: "Confirm cancellation",
                                      style: "destructive",
                                      onPress: () => {
                                        setPickupDetailsReservation(null);
                                        void confirmCancellation(reservation);
                                      },
                                    },
                                  ],
                                );
                              }}
                            >
                              <Text style={styles.cancelReservationText}>
                                Cancel reservation
                              </Text>
                            </Pressable>
                          ) : null}
                        </>
                      );
                    })()
                  : null}
              </ScrollView>

              <Pressable
                style={styles.closeModalButton}
                onPress={() =>
                  setPickupDetailsReservation(null)
                }
              >
                <Text style={styles.closeModalText}>Close</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* Review modal */}
        <Modal
          visible={reviewReservation !== null}
          transparent
          animationType="slide"
          onRequestClose={() => {
            if (!submittingReview) {
              setReviewReservation(null);
            }
          }}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.reviewModal}>
              <Text style={styles.modalTitle}>
                Rate your food
              </Text>

              {reviewReservation ? (
                <>
                  <Text style={styles.modalFoodTitle}>
                    {reviewReservation.listing.title}
                  </Text>

                  <Text style={styles.modalShopName}>
                    {reviewReservation.listing.business.name}
                  </Text>
                </>
              ) : null}

              <Text style={styles.ratingLabel}>
                How was your experience?
              </Text>

              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Pressable
                    key={star}
                    disabled={submittingReview}
                    onPress={() => setReviewRating(star)}
                    style={styles.starButton}
                  >
                    <Text
                      style={[
                        styles.starText,
                        star <= reviewRating &&
                          styles.selectedStar,
                      ]}
                    >
                      ★
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.ratingDescription}>
                {reviewRating} out of 5 stars
              </Text>

              <Text style={styles.commentLabel}>
                Comment (optional)
              </Text>

              <TextInput
                style={styles.commentInput}
                placeholder="Share your experience..."
                placeholderTextColor={COLORS.muted}
                value={reviewComment}
                onChangeText={setReviewComment}
                multiline
                maxLength={1000}
                editable={!submittingReview}
                textAlignVertical="top"
              />

              <Text style={styles.characterCount}>
                {reviewComment.length}/1000
              </Text>

              <Pressable
                style={[
                  styles.submitReviewButton,
                  submittingReview && styles.disabledButton,
                ]}
                disabled={submittingReview}
                onPress={() => void handleSubmitReview()}
              >
                <Text style={styles.submitReviewText}>
                  {submittingReview
                    ? "Submitting..."
                    : "Submit review"}
                </Text>
              </Pressable>

              <Pressable
                style={styles.closeModalButton}
                disabled={submittingReview}
                onPress={() => setReviewReservation(null)}
              >
                <Text style={styles.closeModalText}>
                  Cancel
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 20,
  },
  header: {
    marginTop: 3,
  },
  title: {
    fontSize: 25,
    fontWeight: "800",
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.muted,
    marginTop: 3,
  },
  tabs: {
    flexGrow: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 15,
  },
  tab: {
    paddingHorizontal: 10,
    paddingVertical: 13,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  activeTab: {
    borderBottomColor: COLORS.primary,
  },
  tabText: {
    fontSize: 11,
    color: COLORS.text,
  },
  activeTabText: {
    color: COLORS.primary,
    fontWeight: "700",
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 19,
    padding: 11,
    marginBottom: 14,
    shadowColor: "#6C4B35",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  foodRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  foodImage: {
    width: 82,
    height: 82,
    borderRadius: 13,
    backgroundColor: COLORS.background,
  },
  imagePlaceholder: {
    justifyContent: "center",
    alignItems: "center",
  },
  placeholderText: {
    color: COLORS.muted,
    fontSize: 12,
  },
  foodInfo: {
    flex: 1,
    marginLeft: 11,
    alignItems: "flex-start",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginBottom: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  statusText: {
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  foodTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text,
  },
  shopName: {
    fontSize: 10,
    color: COLORS.muted,
    marginTop: 3,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 21,
    marginBottom: 21,
  },
  summaryItem: {
    flex: 1,
  },
  summaryLabel: {
    fontSize: 9,
    color: COLORS.muted,
    marginBottom: 5,
  },
  summaryValue: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.text,
  },
  freePrice: {
    color: COLORS.primary,
  },
  detailsButton: {
    height: 43,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  detailsButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  reviewedBadge: {
    marginTop: 10,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#EAF4E9",
  },
  reviewedBadgeText: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: "800",
  },
  reviewButton: {
    height: 43,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 9,
  },
  reviewButtonText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.6,
  },
  emptyBox: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 22,
    alignItems: "center",
    marginTop: 5,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "center",
  },
  emptyDescription: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 18,
  },
  refreshButton: {
    marginTop: 15,
    paddingHorizontal: 22,
    paddingVertical: 10,
    backgroundColor: COLORS.primaryLight,
    borderRadius: 10,
  },
  refreshText: {
    color: COLORS.primary,
    fontWeight: "700",
    fontSize: 12,
  },
  errorBox: {
    backgroundColor: "#FCEAE8",
    padding: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  errorText: {
    color: COLORS.red,
    fontSize: 12,
  },
  retryText: {
    color: COLORS.primary,
    fontWeight: "700",
    fontSize: 12,
    marginTop: 7,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  pickupModal: {
    backgroundColor: COLORS.card,
    borderRadius: 22,
    padding: 18,
    maxHeight: "90%",
  },
  pickupInfo: {
    marginTop: 18,
    gap: 10,
  },
  pickupInfoText: {
    fontSize: 13,
    color: COLORS.text,
    lineHeight: 20,
  },
  pickupCode: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.primary,
    marginVertical: 5,
  },
  mapHeading: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.text,
    marginTop: 20,
    marginBottom: 8,
  },
  locationUnavailable: {
    color: COLORS.muted,
    fontSize: 12,
    padding: 14,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    marginTop: 8,
  },
  cancelReservationButton: {
    backgroundColor: "#FCEAE8",
    padding: 13,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 15,
  },
  cancelReservationText: {
    color: COLORS.red,
    fontWeight: "800",
    fontSize: 13,
  },
  reviewModal: {
    backgroundColor: COLORS.card,
    borderRadius: 22,
    padding: 22,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "center",
  },
  modalFoodTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
    textAlign: "center",
    marginTop: 13,
  },
  modalShopName: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: "center",
    marginTop: 4,
  },
  ratingLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text,
    textAlign: "center",
    marginTop: 24,
  },
  starsRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 12,
  },
  starButton: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  starText: {
    fontSize: 39,
    color: COLORS.border,
  },
  selectedStar: {
    color: COLORS.star,
  },
  ratingDescription: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: "center",
    marginTop: 5,
  },
  commentLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 20,
    marginBottom: 8,
  },
  commentInput: {
    minHeight: 95,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    color: COLORS.text,
    backgroundColor: "#FFFCFA",
  },
  characterCount: {
    fontSize: 10,
    color: COLORS.muted,
    textAlign: "right",
    marginTop: 5,
  },
  submitReviewButton: {
    height: 47,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 19,
  },
  submitReviewText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  closeModalButton: {
    alignItems: "center",
    paddingVertical: 13,
    marginTop: 4,
  },
  closeModalText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.muted,
  },
});
