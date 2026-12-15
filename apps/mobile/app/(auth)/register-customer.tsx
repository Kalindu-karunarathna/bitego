import { registerSchema } from "@bitego/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ApiRequestError } from "@/api/client";
import { useAuth } from "@/features/auth/AuthProvider";
import { AuthScreen, BrandBanner, BrandButton, BrandField, FormCard } from "@/features/auth/brand";
import { toFieldErrors } from "@/features/auth/formErrors";

export default function RegisterCustomer() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    setFormError(null);
    const parsed = registerSchema.safeParse({
      role: "CUSTOMER",
      fullName: form.fullName,
      email: form.email,
      password: form.password,
      phone: form.phone.trim() || undefined,
    });
    if (!parsed.success) return setErrors(toFieldErrors(parsed.error.issues));
    setErrors({});
    setBusy(true);
    try {
      await register(parsed.data);
    } catch (e) {
      if (e instanceof ApiRequestError && e.details) setErrors(toFieldErrors(e.details as never));
      setFormError(e instanceof Error ? e.message : "Could not create the account");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen compact variant="customer" title="Join as a customer" subtitle="Rescue tasty surplus food near you at a lower price." onBack={() => router.back()}>
      <FormCard>
        <BrandField label="Full name" icon="user" value={form.fullName} onChangeText={set("fullName")} error={errors.fullName} autoCapitalize="words" autoComplete="name" placeholder="Your name" />
        <BrandField label="Email" icon="mail" value={form.email} onChangeText={set("email")} error={errors.email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" />
        <BrandField label="Phone" icon="phone" optional value={form.phone} onChangeText={set("phone")} error={errors.phone} keyboardType="phone-pad" autoComplete="tel" placeholder="0771234567" />
        <BrandField label="Password" icon="lock" value={form.password} onChangeText={set("password")} error={errors.password} secure autoCapitalize="none" autoComplete="new-password" placeholder="Choose a password" />
        {formError ? <BrandBanner tone="error">{formError}</BrandBanner> : null}
        <BrandButton title="Create account" icon="arrow" onPress={submit} loading={busy} />
      </FormCard>
      <BrandButton title="Back" variant="link" onPress={() => router.back()} />
    </AuthScreen>
  );
}
