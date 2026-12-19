import { BUSINESS_TYPES, registerSchema, type BusinessType } from "@bitego/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ApiRequestError } from "@/api/client";
import { LocationPicker, type Coordinates } from "@/components/LocationPicker";
import { useAuth } from "@/features/auth/AuthProvider";
import { AuthScreen, BrandBanner, BrandButton, BrandChips, BrandField, FormCard, SectionTitle } from "@/features/auth/brand";
import { toFieldErrors } from "@/features/auth/formErrors";

const TYPE_LABEL: Record<BusinessType, string> = {
  RESTAURANT: "Restaurant",
  CAFE: "Cafe",
  BAKERY: "Bakery",
  SUPERMARKET: "Supermarket",
  CANTEEN: "Canteen",
  HOTEL: "Hotel",
  SHOP: "Shop",
  OTHER: "Other",
};

export default function RegisterBusiness() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({
    fullName: "", email: "", phone: "", password: "",
    name: "", registrationNo: "", description: "", contactNo: "", addressLine: "", city: "", district: "",
  });
  const [type, setType] = useState<BusinessType | null>(null);
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const opt = (v: string) => v.trim() || undefined;

  async function submit() {
    setFormError(null);
    const parsed = registerSchema.safeParse({
      role: "BUSINESS",
      fullName: form.fullName,
      email: form.email,
      password: form.password,
      phone: opt(form.phone),
      business: {
        name: form.name,
        type: type ?? undefined,
        registrationNo: opt(form.registrationNo),
        description: opt(form.description),
        contactNo: form.contactNo,
        addressLine: form.addressLine,
        city: form.city,
        district: opt(form.district),
        latitude: coords?.latitude,
        longitude: coords?.longitude,
      },
    });
    if (!parsed.success) {
      const e = toFieldErrors(parsed.error.issues);
      if (e["business.latitude"] || e["business.longitude"]) e.location = "Set your shop location";
      if (e["business.type"]) e["business.type"] = "Choose a business type";
      setErrors(e);
      return setFormError("Please fix the highlighted fields.");
    }
    setErrors({});
    setBusy(true);
    try {
      await register(parsed.data);
    } catch (e) {
      if (e instanceof ApiRequestError && Array.isArray(e.details)) setErrors(toFieldErrors(e.details as never));
      setFormError(e instanceof Error ? e.message : "Could not create the account");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      compact
      variant="business"
      title="Join as a business"
      subtitle="Turn surplus food into sales. An admin reviews every business before it can post food."
      onBack={() => router.back()}
    >
      <SectionTitle n={1}>Your details</SectionTitle>
      <FormCard>
        <BrandField label="Your full name" icon="user" value={form.fullName} onChangeText={set("fullName")} error={errors.fullName} autoCapitalize="words" autoComplete="name" />
        <BrandField label="Email" icon="mail" value={form.email} onChangeText={set("email")} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" />
        <BrandField label="Your phone" icon="phone" optional value={form.phone} onChangeText={set("phone")} error={errors.phone} keyboardType="phone-pad" autoComplete="tel" />
        <BrandField label="Password" icon="lock" value={form.password} onChangeText={set("password")} error={errors.password} secure autoCapitalize="none" autoComplete="new-password" placeholder="Choose a password" />
      </FormCard>

      <SectionTitle n={2}>Your business</SectionTitle>
      <FormCard>
        <BrandField label="Business name" icon="store" value={form.name} onChangeText={set("name")} error={errors["business.name"]} autoCapitalize="words" />
        <BrandChips
          label="Type"
          options={BUSINESS_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
          value={type}
          onChange={setType}
          error={errors["business.type"]}
        />
        <BrandField label="Business phone" icon="phone" value={form.contactNo} onChangeText={set("contactNo")} error={errors["business.contactNo"]} keyboardType="phone-pad" placeholder="0112345678" />
        <BrandField label="Registration number" optional value={form.registrationNo} onChangeText={set("registrationNo")} error={errors["business.registrationNo"]} />
        <BrandField label="Description" optional multiline value={form.description} onChangeText={set("description")} error={errors["business.description"]} />
      </FormCard>

      <SectionTitle n={3}>Shop location</SectionTitle>
      <FormCard>
        <BrandField label="Address" icon="pin" value={form.addressLine} onChangeText={set("addressLine")} error={errors["business.addressLine"]} />
        <BrandField label="City" value={form.city} onChangeText={set("city")} error={errors["business.city"]} autoCapitalize="words" />
        <BrandField label="District" optional value={form.district} onChangeText={set("district")} error={errors["business.district"]} autoCapitalize="words" />
        <LocationPicker value={coords} onChange={setCoords} error={errors.location} />
      </FormCard>

      {formError ? <BrandBanner tone="error">{formError}</BrandBanner> : null}
      <BrandButton title="Submit for approval" icon="arrow" onPress={submit} loading={busy} />
      <BrandButton title="Back" variant="link" onPress={() => router.back()} />
    </AuthScreen>
  );
}
