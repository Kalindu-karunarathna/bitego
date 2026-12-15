import { StatusBar } from "expo-status-bar";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, images, shadow } from "@/features/listings/design";
import { Icon, type IconName } from "@/features/listings/Icon";
import { FieldError } from "@/features/listings/kit";

// BiteGo look for the sign-in and sign-up screens (customer and business). Owner: Kalindu.
// Orange hero with the BiteGo pin logo, a cream sheet on top, rounded fields and a big orange button.
// The customer screens use the bright orange hero; the business screens use the deeper brown-orange one.

export type AuthVariant = "customer" | "business";

export function AuthScreen({
  children,
  variant = "customer",
  compact = false,
  title,
  subtitle,
  onBack,
}: {
  children: ReactNode;
  variant?: AuthVariant;
  /** Big centered logo (login) or a small header with a title (sign-up). */
  compact?: boolean;
  title?: string;
  subtitle?: string;
  onBack?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const hero = variant === "business" ? color.primaryDeep : color.primary;
  const glowA = variant === "business" ? color.primary : color.mid;
  const glowB = variant === "business" ? color.mid : color.light;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={[styles.hero, { backgroundColor: hero, paddingTop: insets.top + 16, paddingBottom: compact ? 52 : 70 }]}>
            <View pointerEvents="none" style={[styles.blob, { width: 230, height: 230, top: -80, right: -70, backgroundColor: glowA, opacity: 0.6 }]} />
            <View pointerEvents="none" style={[styles.blob, { width: 190, height: 190, bottom: -70, left: -60, backgroundColor: glowB, opacity: 0.28 }]} />
            {compact ? null : (
              <>
                <View pointerEvents="none" style={[styles.blob, { width: 22, height: 22, top: insets.top + 70, left: 34, backgroundColor: color.amber, opacity: 0.9 }]} />
                <View pointerEvents="none" style={[styles.blob, { width: 12, height: 12, top: insets.top + 130, right: 52, backgroundColor: color.tint, opacity: 0.7 }]} />
              </>
            )}

            {compact ? (
              <View>
                <View style={styles.topRow}>
                  {onBack ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={onBack} style={styles.back}>
                      <Icon name="back" size={20} color="#fff" strokeWidth={2.4} />
                    </Pressable>
                  ) : null}
                  <View style={styles.logoSmall}>
                    <Image source={images.logoMark} style={styles.logoSmallImg} resizeMode="contain" accessibilityLabel="BiteGo logo" />
                  </View>
                  <Text style={styles.wordSmall}>BiteGo</Text>
                </View>
                {title ? <Text style={styles.heroTitle}>{title}</Text> : null}
                {subtitle ? <Text style={styles.heroSub}>{subtitle}</Text> : null}
              </View>
            ) : (
              <View style={styles.center}>
                <View style={styles.logoTile}>
                  <Image source={images.logoMark} style={styles.logoImg} resizeMode="contain" accessibilityLabel="BiteGo logo" />
                </View>
                <Text style={styles.wordmark}>BiteGo</Text>
                <Text style={styles.tagline}>Rescue surplus food near you.</Text>
              </View>
            )}
          </View>
          <View style={styles.sheet}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function FormCard({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function SectionTitle({ n, children }: { n?: number; children: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      {n ? (
        <View style={styles.sectionNo}>
          <Text style={styles.sectionNoText}>{n}</Text>
        </View>
      ) : null}
      <Text style={styles.sectionText}>{children}</Text>
    </View>
  );
}

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  icon?: IconName;
  error?: string;
  secure?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: "none" | "sentences" | "words";
  autoComplete?: TextInputProps["autoComplete"];
  placeholder?: string;
  multiline?: boolean;
  optional?: boolean;
};

export function BrandField({ label, icon, error, optional, secure, multiline, autoComplete, ...rest }: FieldProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secure);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {optional ? <Text style={styles.optional}>  (optional)</Text> : null}
      </Text>
      <View style={[styles.inputWrap, multiline && styles.inputWrapTall, focused && styles.inputFocus, !!error && styles.inputError]}>
        {icon ? <Icon name={icon} size={18} color={error ? color.error : focused ? color.primary : color.muted2} /> : null}
        <TextInput
          value={rest.value}
          onChangeText={rest.onChangeText}
          placeholder={rest.placeholder}
          placeholderTextColor={color.muted2}
          secureTextEntry={secure ? hidden : false}
          keyboardType={rest.keyboardType}
          autoCapitalize={rest.autoCapitalize ?? "sentences"}
          autoComplete={autoComplete}
          autoCorrect={false}
          multiline={multiline}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
          style={[styles.input, multiline && styles.inputMulti]}
        />
        {secure ? (
          <Pressable accessibilityRole="button" accessibilityLabel={hidden ? "Show password" : "Hide password"} hitSlop={10} onPress={() => setHidden((h) => !h)}>
            <Text style={styles.toggle}>{hidden ? "Show" : "Hide"}</Text>
          </Pressable>
        ) : null}
      </View>
      <FieldError>{error}</FieldError>
    </View>
  );
}

export function BrandButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = "primary",
  icon,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "outline" | "link";
  icon?: IconName;
}) {
  const off = disabled || loading;
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        primary && styles.btnPrimary,
        variant === "outline" && styles.btnOutline,
        variant === "link" && styles.btnLink,
        pressed && (primary ? styles.btnPrimaryPressed : styles.pressed),
        off && styles.off,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? "#fff" : color.primary} />
      ) : (
        <>
          <Text style={[styles.btnText, !primary && { color: color.primary }]}>{title}</Text>
          {icon ? <Icon name={icon} size={18} color={primary ? "#fff" : color.primary} strokeWidth={2.4} /> : null}
        </>
      )}
    </Pressable>
  );
}

export function BrandBanner({ tone = "info", children }: { tone?: "error" | "warning" | "info"; children: ReactNode }) {
  const t =
    tone === "error"
      ? { bg: color.errorTint, border: "#F7C6C6", fg: "#9B1C1C", icon: "alert" as const }
      : tone === "warning"
        ? { bg: color.amberSoft, border: color.amberBorder, fg: color.warnText, icon: "info" as const }
        : { bg: color.tintSoft, border: color.tintBorder, fg: color.brownText, icon: "info" as const };
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: t.bg, borderColor: t.border }]}>
      <Icon name={t.icon} size={18} color={t.fg} />
      <Text style={[styles.bannerText, { color: t.fg }]}>{children}</Text>
    </View>
  );
}

export function BrandChips<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  error?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onChange(o.value)}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && { color: "#fff" }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <FieldError>{error}</FieldError>
    </View>
  );
}

export function RoleCard({
  icon,
  title,
  text,
  badge,
  tone,
  onPress,
}: {
  icon: IconName;
  title: string;
  text: string;
  badge?: string;
  tone: AuthVariant;
  onPress: () => void;
}) {
  const accent = tone === "business" ? color.primaryDeep : color.primary;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.role, pressed && styles.pressed]}>
      <View style={[styles.roleIcon, { backgroundColor: tone === "business" ? color.amberTint : color.tint }]}>
        <Icon name={icon} size={26} color={accent} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.roleTitle}>{title}</Text>
        <Text style={styles.roleText}>{text}</Text>
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <Icon name="chevron" size={20} color={color.muted2} />
    </Pressable>
  );
}

export function Perks() {
  const items: { icon: IconName; text: string }[] = [
    { icon: "leaf", text: "Less food waste" },
    { icon: "wallet", text: "Lower prices" },
    { icon: "pin", text: "Close to you" },
  ];
  return (
    <View style={styles.perks}>
      {items.map((p) => (
        <View key={p.text} style={styles.perk}>
          <View style={styles.perkIcon}>
            <Icon name={p.icon} size={16} color={color.primary} />
          </View>
          <Text style={styles.perkText}>{p.text}</Text>
        </View>
      ))}
    </View>
  );
}

export function OrDivider({ children }: { children: string }) {
  return (
    <View style={styles.divider}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerText}>{children}</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: color.page },
  scroll: { flexGrow: 1 },
  hero: { paddingHorizontal: 24, overflow: "hidden", borderBottomLeftRadius: 36, borderBottomRightRadius: 36 },
  blob: { position: "absolute", borderRadius: 999 },
  center: { alignItems: "center", paddingTop: 10 },
  logoTile: {
    width: 92,
    height: 92,
    borderRadius: 28,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#3A1400",
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  logoImg: { width: 66, height: 66 },
  wordmark: { marginTop: 16, fontSize: 38, fontWeight: "800", color: "#fff", letterSpacing: -1 },
  tagline: { marginTop: 4, fontSize: 15, color: color.tint, fontWeight: "500" },
  topRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  logoSmall: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  logoSmallImg: { width: 32, height: 32 },
  wordSmall: { fontSize: 22, fontWeight: "800", color: "#fff", letterSpacing: -0.4 },
  heroTitle: { marginTop: 22, fontSize: 28, fontWeight: "800", color: "#fff", letterSpacing: -0.6 },
  heroSub: { marginTop: 6, fontSize: 14.5, lineHeight: 21, color: color.tint },
  sheet: { flex: 1, marginTop: -30, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: color.page, paddingHorizontal: 20, paddingTop: 26, paddingBottom: 34, gap: 14 },
  card: { backgroundColor: color.surface, borderRadius: 22, padding: 20, borderWidth: 1, borderColor: color.softLine, gap: 14, ...shadow },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  sectionNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
  sectionNoText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  sectionText: { fontSize: 17, fontWeight: "800", color: color.text },
  field: { gap: 6 },
  label: { fontSize: 13.5, fontWeight: "700", color: color.label },
  optional: { color: color.muted2, fontWeight: "400" },
  inputWrap: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.cream, paddingHorizontal: 14 },
  inputWrapTall: { alignItems: "flex-start", paddingTop: 14 },
  inputFocus: { borderColor: color.mid, backgroundColor: "#fff" },
  inputError: { borderColor: color.error, backgroundColor: color.errorTint },
  input: { flex: 1, minWidth: 0, fontSize: 16, color: color.text, paddingVertical: 12 },
  inputMulti: { minHeight: 76, textAlignVertical: "top", paddingTop: 0 },
  toggle: { fontSize: 13.5, fontWeight: "700", color: color.primary },
  btn: { minHeight: 54, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18 },
  btnPrimary: { backgroundColor: color.primary, shadowColor: color.primary, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  btnPrimaryPressed: { backgroundColor: color.primaryDeep, transform: [{ scale: 0.985 }] },
  btnOutline: { backgroundColor: "#fff", borderWidth: 1.5, borderColor: color.lineStrong },
  btnLink: { minHeight: 44 },
  btnText: { fontSize: 16, fontWeight: "800", color: "#fff" },
  pressed: { opacity: 0.82 },
  off: { opacity: 0.5 },
  banner: { flexDirection: "row", gap: 10, alignItems: "flex-start", borderWidth: 1, borderRadius: 14, padding: 12 },
  bannerText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "500" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1.5, borderColor: color.lineStrong, backgroundColor: "#fff" },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipText: { fontSize: 14, fontWeight: "700", color: color.brownText },
  role: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#fff", borderRadius: 20, padding: 16, borderWidth: 1, borderColor: color.softLine, ...shadow },
  roleIcon: { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  roleTitle: { fontSize: 17, fontWeight: "800", color: color.text },
  roleText: { marginTop: 2, fontSize: 13.5, lineHeight: 19, color: color.muted },
  badge: { alignSelf: "flex-start", marginTop: 8, backgroundColor: color.amberTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 11.5, fontWeight: "800", color: color.warnText },
  perks: { flexDirection: "row", justifyContent: "space-around", marginTop: 6 },
  perk: { alignItems: "center", gap: 6, flex: 1 },
  perkIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: color.tint, alignItems: "center", justifyContent: "center" },
  perkText: { fontSize: 12.5, fontWeight: "600", color: color.muted },
  divider: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 2 },
  dividerLine: { flex: 1, height: 1, backgroundColor: color.line },
  dividerText: { fontSize: 13, color: color.muted2, fontWeight: "600" },
});
