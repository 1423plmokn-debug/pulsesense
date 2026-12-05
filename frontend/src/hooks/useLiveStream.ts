import { useEffect, useRef, useState } from "react";
import type {
  LiveDevicePayload,
  LiveMetricsPayload,
  LiveSessionPayload,
  LiveUpdateMessage,
} from "../types/pulsesense";

const WAVEFORM_BUFFER_SIZE = 340;
const INITIAL_METRICS: LiveMetricsPayload = {
  bpm: null,
  spo2: null,
  spo2_is_experimental: true,
  hrv_rmssd: null,
  hrv_sdnn: null,
  ibi_ms: null,
  perfusion_index: null,
  sqi: 0,
  finger_detected: false,
  is_valid: false,
  signal_state: "disconnected",
  reasons: [],
};

const INITIAL_DEVICE: LiveDevicePayload = {
  connected: false,
  mode: "serial",
  port: null,
  scenario: "normal",
  packets_per_sec: 0,
  sensor_status: "disconnected",
};

export interface LiveStreamState {
  wsConnected: boolean;
  timestampMs: number;
  metrics: LiveMetricsPayload;
  device: LiveDevicePayload;
  session: LiveSessionPayload | null;
  waveformRef: React.MutableRefObject<number[]>;
  waveformTick: number;
  sqiSamples: number[];
}

export function useLiveStream(): LiveStreamState {
  const [wsConnected, setWsConnected] = useState(false);
  const [timestampMs, setTimestampMs] = useState(0);
  const [metrics, setMetrics] = useState<LiveMetricsPayload>(INITIAL_METRICS);
  const [device, setDevice] = useState<LiveDevicePayload>(INITIAL_DEVICE);
  const [session, setSession] = useState<LiveSessionPayload | null>(null);
  const [waveformTick, setWaveformTick] = useState(0);
  const [sqiSamples, setSqiSamples] = useState<number[]>([]);

  const waveformRef = useRef<number[]>([]);
  const lastSqiPushRef = useRef<number>(0);

  useEffect(() => {
    let isUnmounted = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let retryDelayMs = 1000;

    const connect = () => {
      if (isUnmounted) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws/live`;

      try {
        socket = new WebSocket(wsUrl);
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (isUnmounted) return;
        retryDelayMs = 1000;
        setWsConnected(true);
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        if (isUnmounted) return;
        try {
          const payload = JSON.parse(event.data) as LiveUpdateMessage;
          if (payload.type !== "live_update") return;

          setTimestampMs(payload.timestamp_ms);
          setMetrics(payload.metrics);
          setDevice(payload.device);
          setSession(payload.session);

          if (
            Array.isArray(payload.waveform_points) &&
            payload.waveform_points.length > 0
          ) {
            const nextBuf = waveformRef.current.concat(payload.waveform_points);
            if (nextBuf.length > WAVEFORM_BUFFER_SIZE) {
              nextBuf.splice(0, nextBuf.length - WAVEFORM_BUFFER_SIZE);
            }
            waveformRef.current = nextBuf;
            setWaveformTick((t) => (t + 1) % 100000);
          } else if (!payload.device.connected) {
            waveformRef.current = [];
            setWaveformTick((t) => (t + 1) % 100000);
          }

          // Sample SQI once every ~1.0s when streaming so the 56-dot matrix animates live
          const now = Date.now();
          if (payload.device.connected && now - lastSqiPushRef.current >= 1000) {
            lastSqiPushRef.current = now;
            setSqiSamples((prev) => {
              const next = prev.concat(Math.round(payload.metrics.sqi));
              return next.length > 56 ? next.slice(next.length - 56) : next;
            });
          }
        } catch {
          // ignore malformed frames cleanly
        }
      };

      socket.onclose = () => {
        if (isUnmounted) return;
        setWsConnected(false);
        scheduleReconnect();
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    const scheduleReconnect = () => {
      if (isUnmounted || reconnectTimer !== null) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        retryDelayMs = Math.min(8000, Math.round(retryDelayMs * 1.6));
        connect();
      }, retryDelayMs);
    };

    connect();

    return () => {
      isUnmounted = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, []);

  return {
    wsConnected,
    timestampMs,
    metrics,
    device,
    session,
    waveformRef,
    waveformTick,
    sqiSamples,
  };
}
