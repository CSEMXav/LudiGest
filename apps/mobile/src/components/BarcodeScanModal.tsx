import { useEffect, useState } from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const P = {
  bg:      "#fef9f0",
  ink:     "#1e1610",
  ink2:    "#5b4d40",
  primary: "#d24a1f",
  ocre:    "#e8a82f",
};

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Appelé une seule fois par ouverture, avec le code lu (déjà nettoyé). */
  onScan: (code: string) => void;
  title?: string;
  hint?: string;
}

/**
 * Plein écran caméra pour lire un code-barres (EAN/UPC/Code128/QR) et le renvoyer au formulaire appelant.
 * Le premier code lu ferme la lecture : le parent décide s'il ferme le modal.
 */
export function BarcodeScanModal({ visible, onClose, onScan, title = "Scanner le code-barres", hint = "Pointez la caméra vers le code-barres au dos de la boîte" }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [locked, setLocked] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!visible) return;
    setLocked(false);
    if (!permission?.granted) requestPermission();
  }, [visible]);

  function handleBarcode({ data }: BarcodeScanningResult) {
    const code = (data ?? "").trim();
    if (locked || !code) return;
    setLocked(true);
    onScan(code);
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {permission?.granted ? (
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "qr"] }}
            onBarcodeScanned={locked ? undefined : handleBarcode}
          >
            <View style={{ flex: 1 }}>
              <View style={s.maskTop} />
              <View style={s.maskRow}>
                <View style={s.maskSide} />
                <View style={s.frame}>
                  <View style={[s.corner, s.cornerTL]} />
                  <View style={[s.corner, s.cornerTR]} />
                  <View style={[s.corner, s.cornerBL]} />
                  <View style={[s.corner, s.cornerBR]} />
                </View>
                <View style={s.maskSide} />
              </View>
              <View style={s.maskBottom}>
                <Text style={s.hint}>{locked ? "Code lu ✓" : hint}</Text>
                {locked && (
                  <TouchableOpacity style={s.retryBtn} onPress={() => setLocked(false)}>
                    <Text style={s.retryBtnText}>Scanner à nouveau</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </CameraView>
        ) : (
          <View style={s.permBox}>
            <Text style={{ fontSize: 40, marginBottom: 12 }}>📷</Text>
            <Text style={s.permTitle}>Accès caméra requis</Text>
            <Text style={s.permText}>Autorisez la caméra pour lire le code-barres de la boîte.</Text>
            <TouchableOpacity style={s.permBtn} onPress={requestPermission}>
              <Text style={s.permBtnText}>Autoriser la caméra</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Barre de titre + fermeture, par-dessus la caméra */}
        <View style={[s.topBar, { paddingTop: insets.top + 10 }]}>
          <Text style={s.topTitle} numberOfLines={1}>{title}</Text>
          <TouchableOpacity style={s.closeBtn} onPress={onClose} hitSlop={10}>
            <Text style={s.closeText}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const FRAME_W = 260;
const FRAME_H = 160;
const CORNER_LEN = 28;
const CORNER_W = 4;

const s = StyleSheet.create({
  maskTop:     { flex: 1, backgroundColor: "rgba(0,0,0,0.62)" },
  maskRow:     { flexDirection: "row", height: FRAME_H },
  maskSide:    { flex: 1, backgroundColor: "rgba(0,0,0,0.62)" },
  maskBottom:  { flex: 1, backgroundColor: "rgba(0,0,0,0.62)", alignItems: "center", paddingTop: 28 },
  frame:       { width: FRAME_W, height: FRAME_H, overflow: "hidden" },
  corner:      { position: "absolute", borderColor: P.ocre, width: CORNER_LEN, height: CORNER_LEN },
  cornerTL:    { top: 0, left: 0, borderTopWidth: CORNER_W, borderLeftWidth: CORNER_W, borderTopLeftRadius: 6 },
  cornerTR:    { top: 0, right: 0, borderTopWidth: CORNER_W, borderRightWidth: CORNER_W, borderTopRightRadius: 6 },
  cornerBL:    { bottom: 0, left: 0, borderBottomWidth: CORNER_W, borderLeftWidth: CORNER_W, borderBottomLeftRadius: 6 },
  cornerBR:    { bottom: 0, right: 0, borderBottomWidth: CORNER_W, borderRightWidth: CORNER_W, borderBottomRightRadius: 6 },
  hint:        { color: "rgba(255,255,255,0.85)", fontSize: 14, textAlign: "center", paddingHorizontal: 40, fontWeight: "500" },
  retryBtn:    { marginTop: 16, backgroundColor: P.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 100 },
  retryBtnText:{ color: "#fff", fontWeight: "700", fontSize: 14 },

  topBar:      { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 10, backgroundColor: "rgba(0,0,0,0.45)" },
  topTitle:    { flex: 1, color: "#fff", fontSize: 16, fontWeight: "700" },
  closeBtn:    { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  closeText:   { color: "#fff", fontSize: 18, fontWeight: "700", lineHeight: 20 },

  permBox:     { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: P.bg },
  permTitle:   { fontSize: 20, fontWeight: "700", color: P.ink, marginBottom: 8 },
  permText:    { fontSize: 14, color: P.ink2, textAlign: "center", lineHeight: 20, marginBottom: 24 },
  permBtn:     { backgroundColor: P.primary, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 14 },
  permBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
});
