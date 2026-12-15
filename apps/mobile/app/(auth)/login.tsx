import { useRouter } from "expo-router";
import { useState } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { AuthScreen, BrandBanner, BrandButton, BrandField, FormCard, OrDivider, Perks } from "@/features/auth/brand";
import { Text } from "react-native";
import { color } from "@/features/listings/design";

export default function Login() {
  const { signIn, notice } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!email.trim() || !password) return setError("Enter your email and password");
    setError(null);
    setBusy(true);
    try {
      await signIn(email, password); // the root layout moves us to the right screen
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen>
      <FormCard>
        <Text style={{ fontSize: 24, fontWeight: "800", color: color.text, letterSpacing: -0.4 }}>Welcome back</Text>
        <Text style={{ fontSize: 14.5, color: color.muted, marginTop: -8 }}>Log in to find food worth rescuing.</Text>
        {notice ? <BrandBanner tone="warning">{notice}</BrandBanner> : null}
        <BrandField label="Email" icon="mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" />
        <BrandField label="Password" icon="lock" value={password} onChangeText={setPassword} secure autoCapitalize="none" autoComplete="password" placeholder="Your password" />
        {error ? <BrandBanner tone="error">{error}</BrandBanner> : null}
        <BrandButton title="Log in" icon="arrow" onPress={submit} loading={busy} />
      </FormCard>
      <OrDivider>New to BiteGo?</OrDivider>
      <BrandButton title="Create an account" variant="outline" onPress={() => router.push("/register")} />
      <Perks />
    </AuthScreen>
  );
}
