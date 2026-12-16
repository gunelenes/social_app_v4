// src/components/ImageViewer.tsx
// Tam ekran görsel görüntüleyici. Ek paket kullanmadan PanResponder + Animated ile:
// iki parmakla yakınlaştırma, yakınken sürükleme, çift dokunuşla yakınlaştırma,
// aşağı kaydırarak / X butonuyla / geri tuşuyla kapatma, çoklu görselde yatay geçiş.
//
// Kullanım: herhangi bir yerden openImageViewer([url1, url2], başlangıçIndeksi).
// <ImageViewerHost /> uygulama kökünde bir kez bulunur (App.tsx).
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  FlatList,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";

/* ================= Global açma fonksiyonu ================= */

type ViewerState = { images: string[]; index: number } | null;
let listener: ((state: ViewerState) => void) | null = null;

/** Tam ekran görüntüleyiciyi açar. Boş URL'ler atlanır. */
export function openImageViewer(images: (string | null | undefined)[], index = 0) {
  const list = images.filter((u): u is string => !!u);
  if (!list.length || !listener) return;
  listener({ images: list, index: Math.min(Math.max(index, 0), list.length - 1) });
}

/* ================= Sabitler ================= */

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 250;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 0.8;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

const touchDistance = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};

const touchMidpoint = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
};

/* ================= Yakınlaştırılabilir tek görsel ================= */

type ZoomableImageProps = {
  uri: string;
  width: number;
  height: number;
  /** Aşağı kaydırarak kapatma ilerlemesi (tüm görüntüleyici bunu kullanır). */
  dismissY: Animated.Value;
  onZoomChange: (zoomed: boolean) => void;
  onClose: () => void;
};

function ZoomableImage({ uri, width, height, dismissY, onZoomChange, onClose }: ZoomableImageProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  // Animated değerlerinin JS tarafındaki güncel kopyası
  const current = useRef({ scale: 1, x: 0, y: 0 });
  // Görselin "contain" ile ekrana sığmış boyutu (sürükleme sınırları için)
  const fitted = useRef({ w: width, h: height });

  const gesture = useRef({
    mode: null as null | "pinch" | "pan" | "dismiss",
    startDist: 0,
    startScale: 1,
    startMid: { x: 0, y: 0 },
    startTouch: { x: 0, y: 0 },
    startX: 0,
    startY: 0,
  });
  const lastTap = useRef(0);

  const bounds = (s: number) => ({
    x: Math.max(0, (fitted.current.w * s - width) / 2),
    y: Math.max(0, (fitted.current.h * s - height) / 2),
  });

  const setTransform = (s: number, x: number, y: number) => {
    current.current = { scale: s, x, y };
    scale.setValue(s);
    translateX.setValue(x);
    translateY.setValue(y);
  };

  const animateTo = (s: number, x: number, y: number) => {
    current.current = { scale: s, x, y };
    const cfg = { useNativeDriver: true, friction: 7, tension: 60 };
    Animated.parallel([
      Animated.spring(scale, { toValue: s, ...cfg }),
      Animated.spring(translateX, { toValue: x, ...cfg }),
      Animated.spring(translateY, { toValue: y, ...cfg }),
    ]).start();
    onZoomChange(s > MIN_SCALE);
  };

  /** Hareket bitince ölçeği ve konumu geçerli sınırlara oturtur. */
  const settle = () => {
    const s = clamp(current.current.scale, MIN_SCALE, MAX_SCALE);
    if (s <= MIN_SCALE + 0.01) {
      animateTo(MIN_SCALE, 0, 0);
      return;
    }
    const b = bounds(s);
    animateTo(s, clamp(current.current.x, -b.x, b.x), clamp(current.current.y, -b.y, b.y));
  };

  const beginPinch = (e: GestureResponderEvent) => {
    const g = gesture.current;
    g.mode = "pinch";
    g.startDist = touchDistance(e) || 1;
    g.startScale = current.current.scale;
    g.startMid = touchMidpoint(e);
    g.startX = current.current.x;
    g.startY = current.current.y;
  };

  const beginSingle = (e: GestureResponderEvent) => {
    const g = gesture.current;
    const t = e.nativeEvent.touches[0];
    g.mode = current.current.scale > MIN_SCALE ? "pan" : "dismiss";
    g.startTouch = { x: t.pageX, y: t.pageY };
    g.startX = current.current.x;
    g.startY = current.current.y;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // İki parmak her zaman bizim; yakınken tek parmak sürüklemesi de (liste kaymasın).
        onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponderCapture: (e, g) =>
          e.nativeEvent.touches.length >= 2 ||
          (current.current.scale > MIN_SCALE && (Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2)),
        // Yakın değilken belirgin dikey hareket → aşağı kaydırarak kapatma.
        // Yatay hareket listeye kalır (görseller arası geçiş).
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderTerminationRequest: () => false,

        onPanResponderGrant: (e) => {
          gesture.current.mode = null;
          if (e.nativeEvent.touches.length >= 2) beginPinch(e);
          else beginSingle(e);
        },

        onPanResponderMove: (e) => {
          const g = gesture.current;
          const touches = e.nativeEvent.touches;

          if (touches.length >= 2) {
            if (g.mode !== "pinch") {
              if (g.mode === "dismiss") {
                Animated.spring(dismissY, { toValue: 0, useNativeDriver: true }).start();
              }
              beginPinch(e);
            }
            const s = clamp((g.startScale * touchDistance(e)) / g.startDist, MIN_SCALE * 0.7, MAX_SCALE * 1.3);
            const mid = touchMidpoint(e);
            setTransform(s, g.startX + (mid.x - g.startMid.x), g.startY + (mid.y - g.startMid.y));
            return;
          }

          if (touches.length === 1) {
            // Pinch sırasında bir parmak kalktıysa kalan parmakla devam et.
            if (g.mode === "pinch" || g.mode === null) beginSingle(e);
            const t = touches[0];
            const dx = t.pageX - g.startTouch.x;
            const dy = t.pageY - g.startTouch.y;
            if (g.mode === "pan") {
              setTransform(current.current.scale, g.startX + dx, g.startY + dy);
            } else if (g.mode === "dismiss") {
              dismissY.setValue(dy);
            }
          }
        },

        onPanResponderRelease: (_e, gs) => {
          const g = gesture.current;
          if (g.mode === "dismiss") {
            const dy = gs.moveY - g.startTouch.y;
            if (Math.abs(dy) > DISMISS_DISTANCE || Math.abs(gs.vy) > DISMISS_VELOCITY) {
              onClose();
            } else {
              Animated.spring(dismissY, { toValue: 0, useNativeDriver: true }).start();
            }
          } else {
            settle();
          }
          g.mode = null;
        },

        onPanResponderTerminate: () => {
          Animated.spring(dismissY, { toValue: 0, useNativeDriver: true }).start();
          settle();
          gesture.current.mode = null;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, height]
  );

  const onTap = (e: GestureResponderEvent) => {
    const now = Date.now();
    if (now - lastTap.current > DOUBLE_TAP_MS) {
      lastTap.current = now;
      return;
    }
    lastTap.current = 0;

    if (current.current.scale > MIN_SCALE) {
      animateTo(MIN_SCALE, 0, 0);
      return;
    }
    // Dokunulan noktaya doğru yakınlaştır
    const { locationX, locationY } = e.nativeEvent;
    const s = DOUBLE_TAP_SCALE;
    const b = bounds(s);
    animateTo(
      s,
      clamp((width / 2 - locationX) * (s - 1), -b.x, b.x),
      clamp((height / 2 - locationY) * (s - 1), -b.y, b.y)
    );
  };

  return (
    <View style={{ width, height }} {...panResponder.panHandlers}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onTap}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { transform: [{ translateX }, { translateY }, { scale }] },
          ]}
        >
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            cachePolicy="memory-disk"
            onLoad={(e) => {
              const { width: iw, height: ih } = e.source;
              if (!iw || !ih) return;
              const ratio = Math.min(width / iw, height / ih);
              fitted.current = { w: iw * ratio, h: ih * ratio };
            }}
          />
        </Animated.View>
      </Pressable>
    </View>
  );
}

/* ================= Görüntüleyici ================= */

function ViewerContent({ state, onClose }: { state: NonNullable<ViewerState>; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(state.index);
  const [zoomed, setZoomed] = useState(false);
  const dismissY = useRef(new Animated.Value(0)).current;

  const backdropOpacity = dismissY.interpolate({
    inputRange: [-300, 0, 300],
    outputRange: [0.2, 1, 0.2],
    extrapolate: "clamp",
  });

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  const multiple = state.images.length > 1;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]} />

      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: dismissY }] }]}>
        <FlatList
          data={state.images}
          keyExtractor={(uri, i) => `${i}_${uri}`}
          horizontal
          pagingEnabled
          scrollEnabled={multiple && !zoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={state.index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={onMomentumEnd}
          renderItem={({ item }) => (
            <ZoomableImage
              uri={item}
              width={width}
              height={height}
              dismissY={dismissY}
              onZoomChange={setZoomed}
              onClose={onClose}
            />
          )}
        />
      </Animated.View>

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        {multiple ? (
          <View style={styles.counter}>
            <Text style={styles.counterText}>
              {index + 1} / {state.images.length}
            </Text>
          </View>
        ) : (
          <View />
        )}
        <TouchableOpacity
          onPress={onClose}
          style={styles.closeButton}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Kapat"
        >
          <Ionicons name="close" size={26} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Uygulama kökünde bir kez bulunur; openImageViewer çağrılarını dinler. */
export default function ImageViewerHost() {
  const [state, setState] = useState<ViewerState>(null);

  useEffect(() => {
    listener = setState;
    return () => {
      if (listener === setState) listener = null;
    };
  }, []);

  const close = () => setState(null);

  return (
    <Modal
      visible={!!state}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <SafeAreaProvider>{state && <ViewerContent state={state} onClose={close} />}</SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "#000" },
  topBar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  counter: {
    backgroundColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  counterText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
});
