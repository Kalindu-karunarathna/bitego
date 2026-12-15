import { useRouter } from "expo-router";
import { AuthScreen, BrandButton, RoleCard } from "@/features/auth/brand";

export default function ChooseAccountType() {
  const router = useRouter();
  return (
    <AuthScreen compact title="Create your account" subtitle="Choose how you will use BiteGo." onBack={() => router.back()}>
      <RoleCard
        tone="customer"
        icon="bag"
        title="I want to buy food"
        text="Grab good surplus food from places near you at a lower price."
        onPress={() => router.push("/register-customer")}
      />
      <RoleCard
        tone="business"
        icon="store"
        title="I want to sell food"
        text="Restaurants, bakeries, cafes and shops: turn leftovers into sales."
        badge="Needs admin approval"
        onPress={() => router.push("/register-business")}
      />
      <BrandButton title="Already have an account? Log in" variant="link" onPress={() => router.back()} />
    </AuthScreen>
  );
}
