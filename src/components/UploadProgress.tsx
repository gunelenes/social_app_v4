// src/components/UploadProgress.tsx
// Yükleme sırasında ekranın üstünde açılan ilerleme penceresi:
// dönen kum saati, dolan çubuk ve canlı metin ("%45 yüklendi...", "İçerik kontrol ediliyor...").
// Açıkken arkadaki butonlara dokunulamaz; bu çift gönderimi de engeller.
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export type UploadStage = "preparing" | "uploading" | "checking";

export type UploadProgressState = {
  visible: boolean;
  stage: UploadStage;
  percent: number;
  /** Çoklu yüklemede kaçıncı dosyada olunduğu */
  current?: number;
  count?: number;
};

const HIDDEN: UploadProgressState = { visible: false, stage: "preparing", percent: 0 };

/** Ekranlarda ilerleme durumunu tutan küçük hook. */
export function useUploadProgress() {
  const [state, setState] = useState<UploadProgressState>(HIDDEN);
  // State bir sonraki render'da güncellenir; arka arkaya gelen iki dokunuşu bu ref yakalar.
  const lockRef = useRef(false);

  /** İşlem başlarken çağrılır; zaten bir işlem sürüyorsa false döner (çift gönderim engeli). */
  const lock = useCallback(() => {
    if (lockRef.current) return false;
    lockRef.current = true;
    return true;
  }, []);

  /** Fotoğraf sıkıştırılırken / yükleme başlamadan önce. */
  const preparing = useCallback(() => setState({ visible: true, stage: "preparing", percent: 0 }), []);

  /** uploads.ts'teki onProgress geri çağrısı olarak doğrudan verilebilir. */
  const onProgress = useCallback((percent: number, current?: number, count?: number) => {
    setState({ visible: true, stage: "uploading", percent, current, count });
  }, []);

  /** Yükleme bitti, AI moderasyon aşaması. */
  const checking = useCallback(
    () => setState((s) => ({ ...s, visible: true, stage: "checking", percent: 100 })),
    []
  );

  /** Pencereyi kapatır ve kilidi açar. */
  const hide = useCallback(() => {
    lockRef.current = false;
    setState(HIDDEN);
  }, []);

  return { state, lock, preparing, onProgress, checking, hide, busy: state.visible };
}

const stageText = (s: UploadProgressState) => {
  if (s.stage === "checking") return "İçerik kontrol ediliyor...";
  if (s.stage === "preparing") return "Hazırlanıyor...";
  const part = s.count && s.count > 1 ? ` (${s.current ?? 1}/${s.count})` : "";
  return `%${s.percent} yüklendi...${part}`;
};

export default function UploadProgress({ state }: { state: UploadProgressState }) {
  const spin = useRef(new Animated.Value(0)).current;
  const fill = useRef(new Animated.Value(0)).current;
  const [barWidth, setBarWidth] = useState(0);

  const checking = state.stage === "checking";

  // Kum saati: dön, kısa dur, tekrar dön (kontrol aşamasında kalkan simgesi sabit durur)
  useEffect(() => {
    if (!state.visible || checking) {
      spin.setValue(0);
      return;
    }
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(spin, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.delay(300),
        Animated.timing(spin, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [state.visible, checking, spin]);

  useEffect(() => {
    if (!state.visible) {
      fill.setValue(0);
      return;
    }
    Animated.timing(fill, {
      toValue: state.percent / 100,
      duration: 200,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [state.visible, state.percent, fill]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] });

  return (
    <Modal visible={state.visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityRole="progressbar" accessibilityLabel={stageText(state)}>
          <Animated.View style={[styles.iconWrap, { transform: [{ rotate }] }]}>
            <Ionicons name={checking ? "shield-checkmark-outline" : "hourglass-outline"} size={34} color="#667eea" />
          </Animated.View>

          <Text style={styles.text}>{stageText(state)}</Text>

          <View style={styles.track} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
            <Animated.View
              style={[
                styles.bar,
                checking && styles.barChecking,
                {
                  width: barWidth,
                  // Çubuk soldan dolsun: genişlik sabit, translateX ile kaydırılır
                  transform: [
                    {
                      translateX: fill.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-barWidth, 0],
                      }),
                    },
                  ],
                },
              ]}
            />
          </View>

          <Text style={styles.hint}>Lütfen uygulamadan çıkma</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  card: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#fff",
    borderRadius: 20,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: "center",
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#eef2ff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  text: { fontSize: 16, fontWeight: "700", color: "#1e293b", marginBottom: 14 },
  track: {
    width: "100%",
    height: 8,
    borderRadius: 4,
    backgroundColor: "#e2e8f0",
    overflow: "hidden",
  },
  bar: { height: "100%", borderRadius: 4, backgroundColor: "#667eea" },
  barChecking: { backgroundColor: "#10b981" },
  hint: { marginTop: 12, fontSize: 12, color: "#94a3b8" },
});
