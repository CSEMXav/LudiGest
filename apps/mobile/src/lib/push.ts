import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { apiFetch } from "./api";

/** Mémorise qu'un jeton push de CE téléphone a bien été enregistré côté serveur (affichage dans Mon compte). */
const PUSH_FLAG_KEY = "ludigest_push_registered";

/** Retourne null si succès, sinon la raison d'échec (pour affichage). */
export async function registerPushToken(): Promise<string | null> {
  console.log("[push] start — isDevice:", Device.isDevice, "env:", Constants.executionEnvironment, "appOwnership:", Constants.appOwnership);

  if (!Device.isDevice) {
    console.log("[push] Not a real device — skip");
    return "Simulateur détecté (pas un vrai appareil).";
  }

  if (Constants.executionEnvironment === "storeClient" || Constants.appOwnership === "expo") {
    console.log("[push] Expo Go — skip");
    return "Expo Go ne supporte pas les notifications push.";
  }

  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Notifications LudiGest",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#C8102E",
        sound: "default",
      });
      console.log("[push] Canal Android créé");
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    console.log("[push] Permission existante:", existingStatus);
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
      console.log("[push] Permission demandée, résultat:", finalStatus);
    }

    if (finalStatus !== "granted") {
      console.log("[push] Permission refusée — finalStatus:", finalStatus);
      return `Permission refusée (statut: ${finalStatus}). Activez les notifications dans les réglages.`;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    console.log("[push] projectId:", projectId);

    if (!projectId) {
      console.warn("[push] projectId EAS introuvable");
      return "Configuration EAS manquante (projectId introuvable).";
    }

    console.log("[push] Appel getExpoPushTokenAsync...");
    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    const pushToken = tokenData.data;
    console.log("[push] Token obtenu :", pushToken);

    await apiFetch("/api/user/push-token", {
      method: "POST",
      body: JSON.stringify({ pushToken }),
    });

    console.log("[push] Token enregistré en base");
    await SecureStore.setItemAsync(PUSH_FLAG_KEY, "1").catch(() => {});
    return null; // succès
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[push] ERREUR:", msg);
    return `Erreur technique: ${msg}`;
  }
}

/** À la déconnexion : retire le token de ce téléphone du compte, sinon il recevrait encore ses notifications. */
export async function unregisterPushToken(): Promise<void> {
  await SecureStore.deleteItemAsync(PUSH_FLAG_KEY).catch(() => {});
  try {
    await apiFetch("/api/user/push-token", { method: "DELETE" });
  } catch (err) {
    console.warn("[push] Retrait du token impossible :", err instanceof Error ? err.message : String(err));
  }
}

export type PushPermission = "granted" | "denied" | "undetermined";

export interface PushStatus {
  /** Faux sur simulateur ou dans Expo Go : les push ne peuvent pas fonctionner. */
  supported: boolean;
  permission: PushPermission;
  /** Vrai si un jeton de ce téléphone a été enregistré sur le serveur (depuis cette installation). */
  registered: boolean;
}

/** État des notifications push sur cet appareil, pour l'afficher dans Mon compte. */
export async function getPushStatus(): Promise<PushStatus> {
  const supported =
    Device.isDevice &&
    Constants.executionEnvironment !== "storeClient" &&
    Constants.appOwnership !== "expo";

  let permission: PushPermission = "undetermined";
  try {
    const { status } = await Notifications.getPermissionsAsync();
    permission = status === "granted" ? "granted" : status === "denied" ? "denied" : "undetermined";
  } catch { /* module indisponible : on reste sur "undetermined" */ }

  const registered = (await SecureStore.getItemAsync(PUSH_FLAG_KEY).catch(() => null)) === "1";
  return { supported, permission, registered };
}
