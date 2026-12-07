import { useEffect, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { BarcodeScanModal } from "@/components/BarcodeScanModal";
import type { GameCategory, GameDTO } from "@ludigest/types";

const P = {
  bg:          "#fef9f0",
  card:        "#ffffff",
  ink:         "#1e1610",
  ink2:        "#5b4d40",
  ink3:        "#9a8b7c",
  rule:        "#ece1cd",
  primary:     "#d24a1f",
  primarySoft: "#fde2d2",
  vert:        "#6a8f3c",
};

const CATEGORIES: { key: GameCategory; label: string; color: string }[] = [
  { key: "famille",  label: "Famille",  color: "#eab308" },
  { key: "initié",   label: "Initié",   color: "#6b7280" },
  { key: "expert",   label: "Expert",   color: "#16a34a" },
  { key: "enfant",   label: "Enfant",   color: "#f97316" },
  { key: "ambiance", label: "Ambiance", color: "#3b82f6" },
  { key: "escape",   label: "Escape",   color: "#ef4444" },
];

interface GameRow {
  id: string;
  name: string;
  type: string;
  category: string;
  summary?: string | null;
  minAge?: number | null;
  minPlayers?: number | null;
  maxPlayers?: number | null;
  duration?: number | null;
  coverUrl?: string | null;
  barcode?: string | null;
  bggId?: string | null;
  status: "AVAILABLE" | "BORROWED" | "SUSPENDED";
}

/** Accepte un ID numérique ou un lien boardgamegeek.com/boardgame/XXXX/... */
function parseBggId(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  const m = v.match(/boardgame(?:expansion)?\/(\d+)/);
  if (m) return m[1];
  return /^\d+$/.test(v) ? v : null;
}

export default function EditGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [game, setGame] = useState<GameRow | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<GameCategory>("famille");
  const [barcode, setBarcode] = useState("");
  const [barcodeOwner, setBarcodeOwner] = useState<string | null>(null);
  const [bggInput, setBggInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  function applyGame(g: GameRow) {
    setGame(g);
    setName(g.name);
    setCategory((g.category as GameCategory) || "famille");
    setBarcode(g.barcode ?? "");
    setBggInput(g.bggId ?? "");
  }

  useEffect(() => {
    apiGet<GameRow>(`/api/games/${id}`)
      .then(applyGame)
      .catch((err: Error) => {
        Alert.alert("Erreur", err.message ?? "Jeu introuvable.", [{ text: "OK", onPress: () => router.back() }]);
      });
  }, [id]);

  /** Prévient si un AUTRE jeu porte déjà ce code-barres (plusieurs exemplaires restent possibles). */
  async function checkBarcode(code: string) {
    const c = code.trim();
    if (!c) { setBarcodeOwner(null); return; }
    try {
      const list = await apiGet<GameDTO[]>(`/api/games?barcode=${encodeURIComponent(c)}`);
      const other = list.find((g) => g.id !== id);
      setBarcodeOwner(other ? other.name : null);
    } catch {
      setBarcodeOwner(null);
    }
  }

  function onScanned(code: string) {
    setScanOpen(false);
    setBarcode(code);
    checkBarcode(code);
  }

  /** ID BGG normalisé à envoyer, ou message d'erreur si la saisie n'est pas exploitable. */
  function resolveBggId(): { bggId: string | null } | { error: string } {
    const raw = bggInput.trim();
    if (!raw) return { bggId: null };
    const parsed = parseBggId(raw);
    return parsed
      ? { bggId: parsed }
      : { error: "ID BGG invalide : saisissez des chiffres ou un lien boardgamegeek.com/boardgame/XXXX." };
  }

  async function save() {
    if (!name.trim()) return Alert.alert("Erreur", "Le nom du jeu est requis.");
    const b = resolveBggId();
    if ("error" in b) return Alert.alert("Erreur", b.error);
    setSaving(true);
    try {
      const updated = await apiPatch<GameRow>(`/api/games/${id}`, {
        name: name.trim(),
        category,
        barcode: barcode.trim() || null,
        bggId: b.bggId,
      });
      applyGame(updated);
      Alert.alert("Enregistré ✓", "La fiche du jeu a été mise à jour.", [{ text: "OK", onPress: () => router.back() }]);
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Enregistrement impossible.");
    }
    setSaving(false);
  }

  /** Enregistre l'ID BGG saisi puis récupère la fiche complète (type, résumé, image, joueurs, durée…). */
  async function enrich() {
    const b = resolveBggId();
    if ("error" in b) return Alert.alert("Erreur", b.error);
    setEnriching(true);
    try {
      const nameChanged = name.trim() && name.trim() !== game?.name;
      if ((b.bggId ?? null) !== (game?.bggId ?? null) || nameChanged) {
        await apiPatch<GameRow>(`/api/games/${id}`, { name: name.trim() || game?.name, bggId: b.bggId });
      }
      const updated = await apiPost<GameRow>(`/api/admin/games/${id}/enrich`, {});
      applyGame(updated);
      Alert.alert("Fiche mise à jour ✓", `Informations récupérées depuis BoardGameGeek (ID ${updated.bggId}).`);
    } catch (err) {
      Alert.alert("BoardGameGeek", err instanceof Error ? err.message : "Impossible de récupérer les infos BGG.");
    }
    setEnriching(false);
  }

  async function toggleStatus() {
    if (!game) return;
    if (game.status === "BORROWED") {
      return Alert.alert("Jeu emprunté", "Impossible de suspendre un jeu actuellement emprunté.");
    }
    const next = game.status === "SUSPENDED" ? "AVAILABLE" : "SUSPENDED";
    setStatusSaving(true);
    try {
      const updated = await apiPatch<GameRow>(`/api/games/${id}`, { status: next });
      setGame((g) => (g ? { ...g, status: updated.status } : g));
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Changement de statut impossible.");
    }
    setStatusSaving(false);
  }

  if (!game) {
    return <View style={{ flex: 1, justifyContent: "center", backgroundColor: P.bg }}><ActivityIndicator color={P.primary} /></View>;
  }

  const playersLabel = game.minPlayers && game.maxPlayers
    ? `👥 ${game.minPlayers === game.maxPlayers ? game.minPlayers : `${game.minPlayers}–${game.maxPlayers}`}`
    : null;
  const statusLabel = game.status === "AVAILABLE" ? "Disponible" : game.status === "BORROWED" ? "Emprunté" : "Suspendu";

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView style={{ backgroundColor: P.bg }} contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        {/* Résumé de la fiche */}
        <View style={s.headCard}>
          {game.coverUrl
            ? <Image source={{ uri: game.coverUrl }} style={s.cover} resizeMode="cover" />
            : <View style={[s.cover, { alignItems: "center", justifyContent: "center" }]}><Text style={{ fontSize: 30 }}>🎲</Text></View>}
          <View style={{ flex: 1 }}>
            <Text style={s.headName} numberOfLines={2}>{game.name}</Text>
            <Text style={s.headMeta}>{game.type}{playersLabel ? ` · ${playersLabel}` : ""}{game.duration ? ` · ⏱ ${game.duration} min` : ""}{game.minAge ? ` · ${game.minAge}+` : ""}</Text>
            <View style={[s.statusPill, { backgroundColor: game.status === "AVAILABLE" ? "#e8f3dc" : game.status === "BORROWED" ? "#fcebd2" : P.primarySoft }]}>
              <Text style={[s.statusPillText, { color: game.status === "AVAILABLE" ? "#3d5a1a" : game.status === "BORROWED" ? "#7d4a0d" : "#7c2410" }]}>● {statusLabel}</Text>
            </View>
          </View>
        </View>

        {/* Code-barres */}
        <Text style={s.label}>Code-barres</Text>
        <View style={s.inlineRow}>
          <TextInput
            style={[s.input, { flex: 1, marginBottom: 0 }]}
            placeholder="Scannez ou saisissez le code"
            placeholderTextColor={P.ink3}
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
        {barcodeOwner
          ? <Text style={s.warn}>⚠️ Ce code-barres est déjà utilisé par « {barcodeOwner} ».</Text>
          : <Text style={s.help}>{barcode.trim() ? "Le jeu pourra être emprunté par scan." : "Aucun code-barres : l’emprunt par scan n’est pas possible."}</Text>}

        {/* BGG */}
        <Text style={s.label}>ID BoardGameGeek</Text>
        <TextInput
          style={s.input}
          placeholder="Ex: 13 ou lien boardgamegeek.com/boardgame/13/catan"
          placeholderTextColor={P.ink3}
          value={bggInput}
          onChangeText={setBggInput}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <TouchableOpacity style={[s.btnOutline, enriching && { opacity: 0.6 }]} onPress={enrich} disabled={enriching}>
          {enriching
            ? <ActivityIndicator color={P.primary} size="small" />
            : <Text style={s.btnOutlineText}>↻ Récupérer les infos depuis BGG</Text>}
        </TouchableOpacity>
        <Text style={s.help}>
          {bggInput.trim()
            ? "Enregistre l’ID et met à jour type, résumé, image, joueurs, durée et âge."
            : "Sans ID, la recherche BGG se fait par le nom du jeu."}
        </Text>

        {/* Nom */}
        <Text style={s.label}>Nom du jeu</Text>
        <TextInput
          style={s.input}
          value={name}
          onChangeText={setName}
          placeholder="Nom"
          placeholderTextColor={P.ink3}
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
              <Text style={[s.categoryText, category === c.key && { color: c.color, fontWeight: "700" }]}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={[s.btn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
          {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.btnText}>Enregistrer</Text>}
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.btnDanger, (statusSaving || game.status === "BORROWED") && { opacity: 0.5 }]}
          onPress={toggleStatus}
          disabled={statusSaving || game.status === "BORROWED"}
        >
          <Text style={s.btnDangerText}>
            {game.status === "SUSPENDED" ? "Réactiver le jeu" : "Suspendre le jeu (masqué des membres)"}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <BarcodeScanModal visible={scanOpen} onClose={() => setScanOpen(false)} onScan={onScanned} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container:      { flexGrow: 1, padding: 20, paddingBottom: 40 },
  headCard:       { flexDirection: "row", gap: 14, alignItems: "center", backgroundColor: P.card, borderRadius: 16, borderWidth: 1, borderColor: P.rule, padding: 12, marginBottom: 22 },
  cover:          { width: 72, height: 72, borderRadius: 12, backgroundColor: P.bg },
  headName:       { fontSize: 16, fontWeight: "700", color: P.ink },
  headMeta:       { fontSize: 12, color: P.ink3, marginTop: 3 },
  statusPill:     { alignSelf: "flex-start", borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3, marginTop: 8 },
  statusPillText: { fontSize: 11, fontWeight: "700" },

  label:          { fontSize: 13, fontWeight: "700", color: P.ink2, marginBottom: 8 },
  input:          { backgroundColor: P.card, borderWidth: 1.5, borderColor: P.rule, borderRadius: 12, padding: 13, fontSize: 15, color: P.ink, marginBottom: 20 },
  inlineRow:      { flexDirection: "row", gap: 8, alignItems: "stretch" },
  scanBtn:        { backgroundColor: P.ink, borderRadius: 12, paddingHorizontal: 14, justifyContent: "center", alignItems: "center", minWidth: 96 },
  scanBtnText:    { color: "#fff", fontSize: 14, fontWeight: "700" },
  help:           { fontSize: 12, color: P.ink3, marginTop: 6, marginBottom: 20, lineHeight: 17 },
  warn:           { fontSize: 12, color: "#b45309", marginTop: 6, marginBottom: 20, lineHeight: 17 },

  categoryGrid:   { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 24 },
  categoryBtn:    { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 2, borderColor: P.rule, backgroundColor: P.card },
  categoryText:   { fontSize: 14, color: P.ink3 },

  btn:            { backgroundColor: P.primary, padding: 16, borderRadius: 12, alignItems: "center", marginBottom: 12 },
  btnText:        { color: "#fff", fontSize: 16, fontWeight: "700" },
  btnOutline:     { borderWidth: 1.5, borderColor: P.primary, padding: 13, borderRadius: 12, alignItems: "center", marginTop: -8 },
  btnOutlineText: { color: P.primary, fontSize: 14, fontWeight: "700" },
  btnDanger:      { borderWidth: 1.5, borderColor: "#fca5a5", padding: 14, borderRadius: 12, alignItems: "center" },
  btnDangerText:  { color: "#dc2626", fontSize: 14, fontWeight: "600" },
});
