import { useCallback, useMemo, useState } from "react";
import {
  View, Text, FlatList, TextInput, TouchableOpacity, Image, StyleSheet,
  ActivityIndicator, RefreshControl, ScrollView,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { apiGet } from "@/lib/api";
import { getStoredLocation } from "@/lib/auth";
import { Pion, CAT_PION } from "@/components/Pion";
import type { GameDTO } from "@ludigest/types";

const P = {
  bg:          "#fef9f0",
  card:        "#ffffff",
  ink:         "#1e1610",
  ink2:        "#5b4d40",
  ink3:        "#9a8b7c",
  rule:        "#ece1cd",
  primary:     "#d24a1f",
  primarySoft: "#fde2d2",
  ocre:        "#e8a82f",
  vert:        "#6a8f3c",
};

const CAT_COLOR: Record<string, string> = {
  escape: "#d24a1f", famille: "#f4c430", ambiance: "#286b7a", enfant: "#e8a82f", "initié": "#5b4d40", expert: "#6a8f3c",
};

type Filter = "all" | "noBarcode" | "noBgg" | "suspended";

function Tag({ ok, okLabel, koLabel }: { ok: boolean; okLabel: string; koLabel: string }) {
  return (
    <View style={[s.tag, { backgroundColor: ok ? "#e8f3dc" : P.primarySoft }]}>
      <Text style={[s.tagText, { color: ok ? "#3d5a1a" : "#7c2410" }]} numberOfLines={1}>{ok ? okLabel : koLabel}</Text>
    </View>
  );
}

/** Gestion des jeux (admin) : retrouver vite les jeux sans code-barres ou sans fiche BGG, et ouvrir leur édition. */
export default function AdminGamesScreen() {
  const router = useRouter();
  const [games, setGames] = useState<GameDTO[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [location, setLocation] = useState("");

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const loc = await getStoredLocation();
      setLocation(loc);
      const data = await apiGet<GameDTO[]>(`/api/games?location=${encodeURIComponent(loc)}`);
      setGames(Array.isArray(data) ? data : []);
    } catch {
      // Erreur passagère : on garde la liste affichée
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  // Rechargé à chaque retour sur l'écran (après une modification de fiche, par exemple)
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const counts = useMemo(() => ({
    all: games.length,
    noBarcode: games.filter((g) => !g.barcode).length,
    noBgg: games.filter((g) => !g.bggId).length,
    suspended: games.filter((g) => g.status === "SUSPENDED").length,
  }), [games]);

  const filters: { key: Filter; label: string }[] = [
    { key: "all",       label: `Tous (${counts.all})` },
    { key: "noBarcode", label: `Sans code-barres (${counts.noBarcode})` },
    { key: "noBgg",     label: `Sans BGG (${counts.noBgg})` },
    { key: "suspended", label: `Suspendus (${counts.suspended})` },
  ];

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games
      .filter((g) =>
        filter === "all" ? true
        : filter === "noBarcode" ? !g.barcode
        : filter === "noBgg" ? !g.bggId
        : g.status === "SUSPENDED")
      .filter((g) => !q || g.name.toLowerCase().includes(q) || (g.barcode ?? "").includes(q) || (g.bggId ?? "") === q)
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [games, search, filter]);

  return (
    <View style={{ flex: 1, backgroundColor: P.bg }}>
      <View style={s.searchRow}>
        <View style={s.searchWrap}>
          <Text style={s.searchIcon}>🔍</Text>
          <TextInput
            style={s.searchInput}
            placeholder="Nom, code-barres ou ID BGG…"
            placeholderTextColor={P.ink3}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
        </View>
        <TouchableOpacity style={s.addBtn} onPress={() => router.push("/admin/add-game")}>
          <Text style={s.addBtnText}>＋</Text>
        </TouchableOpacity>
      </View>
      <Text style={s.locLine}>📍 {location || "…"} · {shown.length} jeu{shown.length > 1 ? "x" : ""}</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipRow} contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}>
        {filters.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity key={f.key} style={[s.chip, active && s.chipActive]} onPress={() => setFilter(f.key)}>
              <Text style={[s.chipText, active && s.chipTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={P.primary} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(g) => g.id}
          contentContainerStyle={{ padding: 12, paddingBottom: 32 }}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={P.primary} />}
          renderItem={({ item }) => {
            const color = CAT_COLOR[item.category] ?? P.ink3;
            return (
              <TouchableOpacity
                style={[s.row, { borderLeftColor: color }]}
                onPress={() => router.push(`/admin/edit-game/${item.id}` as any)}
                activeOpacity={0.8}
              >
                {item.coverUrl ? (
                  <Image source={{ uri: item.coverUrl }} style={s.thumb} resizeMode="cover" />
                ) : (
                  <View style={[s.thumb, { backgroundColor: color + "33", alignItems: "center", justifyContent: "center" }]}>
                    <Pion tint={color} kind={CAT_PION[item.category] ?? "meeple"} w={28} h={28} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                  <View style={s.tagRow}>
                    <Tag ok={!!item.barcode} okLabel={`▮ ${item.barcode}`} koLabel="▮ Sans code-barres" />
                    <Tag ok={!!item.bggId} okLabel={`BGG #${item.bggId}`} koLabel="BGG manquant" />
                  </View>
                  <Text style={[s.status, item.status === "SUSPENDED" && { color: P.primary }]}>
                    {item.status === "AVAILABLE" ? "● Disponible" : item.status === "BORROWED" ? "● Emprunté" : "● Suspendu"}
                  </Text>
                </View>
                <Text style={s.arrow}>›</Text>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={{ alignItems: "center", marginTop: 60 }}>
              <Text style={{ fontSize: 44 }}>🎲</Text>
              <Text style={{ color: P.ink3, marginTop: 8 }}>Aucun jeu ne correspond</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  searchRow:      { flexDirection: "row", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4, gap: 8 },
  searchWrap:     { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: P.card, borderWidth: 1.5, borderColor: P.rule, borderRadius: 12, paddingHorizontal: 10, height: 44 },
  searchIcon:     { fontSize: 14, marginRight: 6 },
  searchInput:    { flex: 1, fontSize: 14, color: P.ink },
  addBtn:         { backgroundColor: P.primary, width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  addBtnText:     { color: "#fff", fontSize: 22, lineHeight: 28 },
  locLine:        { fontSize: 12, color: P.ink3, paddingHorizontal: 14, paddingTop: 6 },
  chipRow:        { flexGrow: 0, flexShrink: 0, paddingVertical: 8 },
  chip:           { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, borderWidth: 1.5, borderColor: P.rule, backgroundColor: P.card },
  chipActive:     { backgroundColor: P.ink, borderColor: P.ink },
  chipText:       { fontSize: 12, fontWeight: "500", color: P.ink },
  chipTextActive: { color: "#fff", fontWeight: "700" },

  row:            { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: P.card, borderRadius: 14, borderWidth: 1, borderColor: P.rule, borderLeftWidth: 4, padding: 10 },
  thumb:          { width: 52, height: 52, borderRadius: 10, backgroundColor: P.bg },
  name:           { fontSize: 14, fontWeight: "700", color: P.ink },
  tagRow:         { flexDirection: "row", gap: 6, marginTop: 5, flexWrap: "wrap" },
  tag:            { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, maxWidth: 190 },
  tagText:        { fontSize: 10, fontWeight: "700" },
  status:         { fontSize: 11, color: P.vert, fontWeight: "600", marginTop: 5 },
  arrow:          { fontSize: 22, color: P.ink3, paddingHorizontal: 4 },
});
