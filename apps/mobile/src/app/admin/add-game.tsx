import { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image,
} from "react-native";
import { useRouter } from "expo-router";
import { apiGet, apiPost, ApiError } from "@/lib/api";
import { BarcodeScanModal } from "@/components/BarcodeScanModal";
import type { GameCategory, GameDTO } from "@ludigest/types";

const CATEGORIES: { key: GameCategory; label: string; color: string }[] = [
  { key: "famille",  label: "Famille",  color: "#eab308" },
  { key: "initié",   label: "Initié",   color: "#6b7280" },
  { key: "expert",   label: "Expert",   color: "#16a34a" },
  { key: "enfant",   label: "Enfant",   color: "#f97316" },
  { key: "ambiance", label: "Ambiance", color: "#3b82f6" },
  { key: "escape",   label: "Escape",   color: "#ef4444" },
];

interface BggDetails {
  bggId: string;
  name: string;
  coverUrl: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  duration: number | null;
  minAge: number | null;
  barcode: string | null;
}

interface QuickAddResult {
  id: string;
  name: string;
  coverUrl?: string | null;
  bggFound: boolean;
}

/** Accepte un ID numérique ou un lien boardgamegeek.com/boardgame/XXXX/... */
function parseBggId(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  const m = v.match(/boardgame(?:expansion)?\/(\d+)/);
  if (m) return m[1];
  return /^\d+$/.test(v) ? v : null;
}

export default function AddGameScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<GameCategory | "">("");
  const [barcode, setBarcode] = useState("");
  const [barcodeOwner, setBarcodeOwner] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [bggInput, setBggInput] = useState("");
  const [bgg, setBgg] = useState<BggDetails | null>(null);
  const [bggLoading, setBggLoading] = useState(false);
  const [bggError, setBggError] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<QuickAddResult | null>(null);
  const [submittedBarcode, setSubmittedBarcode] = useState("");

  /** Prévient si ce code-barres est déjà porté par un jeu de la ludothèque (un 2e exemplaire reste possible). */
  async function checkBarcode(code: string) {
    const c = code.trim();
    if (!c) { setBarcodeOwner(null); return; }
    try {
      const list = await apiGet<GameDTO[]>(`/api/games?barcode=${encodeURIComponent(c)}`);
      setBarcodeOwner(list.length > 0 ? list[0].name : null);
    } catch {
      setBarcodeOwner(null);
    }
  }

  function onScanned(code: string) {
    setScanOpen(false);
    setBarcode(code);
    checkBarcode(code);
  }

  /** Vérifie l'ID BGG saisi et pré-remplit le nom (et le code-barres s'il est connu de BGG). */
  async function fetchBgg() {
    const id = parseBggId(bggInput);
    if (!id) {
      setBgg(null);
      setBggError("Saisissez l'ID BGG (chiffres) ou le lien boardgamegeek.com/boardgame/XXXX.");
      return;
    }
    setBggLoading(true);
    setBggError("");
    try {
      const d = await apiGet<Partial<BggDetails> & { error?: string }>(`/api/bgg/search?bggId=${id}`);
      if (!d || d.error || !d.bggId) {
        setBgg(null);
        setBggError("Aucun jeu BoardGameGeek avec cet identifiant.");
      } else {
        const details = d as BggDetails;
        setBgg(details);
        if (!name.trim()) setName(details.name);
        if (!barcode.trim() && details.barcode) { setBarcode(details.barcode); checkBarcode(details.barcode); }
      }
    } catch {
      setBgg(null);
      setBggError("BoardGameGeek est injoignable pour le moment.");
    }
    setBggLoading(false);
  }

  async function submit(force = false) {
    if (!name.trim()) return Alert.alert("Erreur", "Le nom du jeu est requis.");
    if (!category) return Alert.alert("Erreur", "Choisissez une catégorie.");
    if (bggInput.trim() && !parseBggId(bggInput)) {
      return Alert.alert("ID BGG invalide", "Saisissez des chiffres ou un lien boardgamegeek.com/boardgame/XXXX, ou videz le champ.");
    }

    setLoading(true);
    setResult(null);
    try {
      const data = await apiPost<QuickAddResult>("/api/admin/games/quick-add", {
        name: name.trim(),
        category,
        force,
        bggId: parseBggId(bggInput) ?? undefined,
        barcode: barcode.trim() || undefined,
      });
      setSubmittedBarcode(barcode.trim());
      setResult(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.canForce) {
        setLoading(false);
        Alert.alert(
          "Jeu déjà existant",
          err.message,
          [
            { text: "Annuler", style: "cancel" },
            { text: "Créer en doublon", onPress: () => submit(true) },
          ]
        );
        return;
      }
      Alert.alert("Erreur", err instanceof Error ? err.message : "Une erreur est survenue.");
    }
    setLoading(false);
  }

  function resetForm() {
    setResult(null);
    setName("");
    setCategory("");
    setBarcode("");
    setBarcodeOwner(null);
    setBggInput("");
    setBgg(null);
    setBggError("");
  }

  if (result) {
    return (
      <View style={s.container}>
        <View style={s.successCard}>
          {result.coverUrl
            ? <Image source={{ uri: result.coverUrl }} style={s.successCover} resizeMode="cover" />
            : <Text style={s.successIcon}>✅</Text>}
          <Text style={s.successTitle}>{result.name}</Text>
          <Text style={s.successSub}>
            {result.bggFound
              ? "Infos récupérées automatiquement depuis BoardGameGeek"
              : "Jeu créé — infos BGG non trouvées"}
            {submittedBarcode ? `\nCode-barres enregistré : ${submittedBarcode}` : "\nAucun code-barres enregistré"}
          </Text>
          <TouchableOpacity style={s.btn} onPress={() => router.back()}>
            <Text style={s.btnText}>Retour à la liste</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.btnSecondary} onPress={() => router.replace(`/admin/edit-game/${result.id}` as any)}>
            <Text style={s.btnSecondaryText}>Compléter la fiche</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.btnSecondary, { marginTop: 10 }]} onPress={resetForm}>
            <Text style={s.btnSecondaryText}>Ajouter un autre jeu</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const canSubmit = !!name.trim() && !!category && !loading;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        <Text style={s.title}>Ajouter un jeu</Text>
        <Text style={s.subtitle}>
          Scannez le code-barres de la boîte et/ou indiquez l’ID BoardGameGeek : les informations du jeu seront récupérées automatiquement.
        </Text>

        {/* Code-barres */}
        <Text style={s.label}>Code-barres</Text>
        <View style={s.inlineRow}>
          <TextInput
            style={[s.input, { flex: 1, marginBottom: 0 }]}
            placeholder="Ex: 3558380012345"
            placeholderTextColor="#9ca3af"
            value={barcode}
            onChangeText={(v) => { setBarcode(v); if (!v.trim()) setBarcodeOwner(null); }}
            onBlur={() => checkBarcode(barcode)}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity style={s.scanBtn} onPress={() => setScanOpen(true)}>
            <Text style={s.scanBtnText}>📷 Scanner</Text>
          </TouchableOpacity>
        </View>
        {barcodeOwner ? (
          <Text style={s.warn}>⚠️ Ce code-barres est déjà utilisé par « {barcodeOwner} » (un 2e exemplaire sera créé).</Text>
        ) : (
          <Text style={s.help}>Facultatif, mais il permet l’emprunt par scan.</Text>
        )}

        {/* ID BGG */}
        <Text style={s.label}>ID BoardGameGeek</Text>
        <View style={s.inlineRow}>
          <TextInput
            style={[s.input, { flex: 1, marginBottom: 0 }]}
            placeholder="Ex: 13 ou lien boardgamegeek.com/boardgame/13/catan"
            placeholderTextColor="#9ca3af"
            value={bggInput}
            onChangeText={(v) => { setBggInput(v); setBgg(null); setBggError(""); }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <TouchableOpacity style={[s.scanBtn, (!bggInput.trim() || bggLoading) && s.btnDisabled]} onPress={fetchBgg} disabled={!bggInput.trim() || bggLoading}>
            {bggLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.scanBtnText}>Vérifier</Text>}
          </TouchableOpacity>
        </View>
        {bggError ? <Text style={s.warn}>{bggError}</Text> : null}
        {bgg ? (
          <View style={s.bggCard}>
            {bgg.coverUrl ? <Image source={{ uri: bgg.coverUrl }} style={s.bggCover} resizeMode="cover" /> : null}
            <View style={{ flex: 1 }}>
              <Text style={s.bggName} numberOfLines={2}>{bgg.name}</Text>
              <Text style={s.bggMeta}>
                BGG #{bgg.bggId}
                {bgg.minPlayers && bgg.maxPlayers ? ` · 👥 ${bgg.minPlayers === bgg.maxPlayers ? bgg.minPlayers : `${bgg.minPlayers}–${bgg.maxPlayers}`}` : ""}
                {bgg.duration ? ` · ⏱ ${bgg.duration} min` : ""}
                {bgg.minAge ? ` · ${bgg.minAge}+` : ""}
              </Text>
            </View>
          </View>
        ) : !bggError ? (
          <Text style={s.help}>Facultatif : sans ID, la recherche se fait par le nom.</Text>
        ) : null}

        {/* Nom */}
        <Text style={s.label}>Nom du jeu</Text>
        <TextInput
          style={s.input}
          placeholder="Ex: Catan, Ticket to Ride..."
          placeholderTextColor="#9ca3af"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />

        {/* Catégorie */}
        <Text style={s.label}>Catégorie</Text>
        <View style={s.categoryGrid}>
          {CATEGORIES.map((c) => (
            <TouchableOpacity
              key={c.key}
              style={[s.categoryBtn, category === c.key && { borderColor: c.color, backgroundColor: c.color + "18" }]}
              onPress={() => setCategory(c.key)}
            >
              <Text style={[s.categoryText, category === c.key && { color: c.color, fontWeight: "700" }]}>
                {c.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {loading ? (
          <View style={s.loadingBox}>
            <ActivityIndicator color="#C8102E" size="large" />
            <Text style={s.loadingText}>Création du jeu et recherche sur BoardGameGeek...</Text>
          </View>
        ) : (
          <TouchableOpacity style={[s.btn, !canSubmit && s.btnDisabled]} onPress={() => submit()} disabled={!canSubmit}>
            <Text style={s.btnText}>Valider et ajouter</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <BarcodeScanModal visible={scanOpen} onClose={() => setScanOpen(false)} onScan={onScanned} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container:       { flexGrow: 1, padding: 20, backgroundColor: "#f9fafb" },
  title:           { fontSize: 22, fontWeight: "700", color: "#111827", marginBottom: 6 },
  subtitle:        { fontSize: 13, color: "#6b7280", marginBottom: 24, lineHeight: 18 },
  label:           { fontSize: 14, fontWeight: "600", color: "#374151", marginBottom: 8 },
  input:           { backgroundColor: "#fff", borderWidth: 1, borderColor: "#d1d5db", borderRadius: 12, padding: 14, fontSize: 15, marginBottom: 20, color: "#111827" },
  inlineRow:       { flexDirection: "row", gap: 8, alignItems: "stretch" },
  scanBtn:         { backgroundColor: "#1e1610", borderRadius: 12, paddingHorizontal: 14, justifyContent: "center", alignItems: "center", minWidth: 96 },
  scanBtnText:     { color: "#fff", fontSize: 14, fontWeight: "700" },
  help:            { fontSize: 12, color: "#9ca3af", marginTop: 6, marginBottom: 20 },
  warn:            { fontSize: 12, color: "#b45309", marginTop: 6, marginBottom: 20, lineHeight: 17 },
  bggCard:         { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: "#bbf7d0", borderRadius: 12, padding: 10, marginTop: 8, marginBottom: 20 },
  bggCover:        { width: 56, height: 56, borderRadius: 8, backgroundColor: "#f3f4f6" },
  bggName:         { fontSize: 14, fontWeight: "700", color: "#111827" },
  bggMeta:         { fontSize: 12, color: "#6b7280", marginTop: 3 },
  categoryGrid:    { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 24 },
  categoryBtn:     { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 2, borderColor: "#e5e7eb", backgroundColor: "#fff" },
  categoryText:    { fontSize: 14, color: "#6b7280" },
  btn:             { backgroundColor: "#C8102E", padding: 16, borderRadius: 12, alignItems: "center", marginBottom: 12 },
  btnDisabled:     { opacity: 0.4 },
  btnText:         { color: "#fff", fontSize: 16, fontWeight: "600" },
  btnSecondary:    { borderWidth: 1.5, borderColor: "#d1d5db", padding: 16, borderRadius: 12, alignItems: "center" },
  btnSecondaryText:{ color: "#374151", fontSize: 15, fontWeight: "500" },
  loadingBox:      { alignItems: "center", padding: 24, gap: 12 },
  loadingText:     { color: "#6b7280", fontSize: 14, textAlign: "center" },
  successCard:     { backgroundColor: "#fff", borderRadius: 20, padding: 28, alignItems: "center", elevation: 2, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  successIcon:     { fontSize: 48, marginBottom: 12 },
  successCover:    { width: 96, height: 96, borderRadius: 14, marginBottom: 14, backgroundColor: "#f3f4f6" },
  successTitle:    { fontSize: 20, fontWeight: "700", color: "#111827", marginBottom: 8, textAlign: "center" },
  successSub:      { fontSize: 13, color: "#6b7280", textAlign: "center", marginBottom: 24, lineHeight: 18 },
});
