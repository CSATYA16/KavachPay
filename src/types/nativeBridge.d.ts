export interface NativeTelemetryPayload {
  activeCall: boolean;
  callLabel?: string;
  screenSharing: boolean;
  screenLabel?: string;
  sdkVersion?: number;
}

export interface KavachAndroidBridgeInterface {
  isNativeApp(): boolean;
  speak(text: string, lang: string): void;
  stopSpeaking(): void;
  getLatestTelemetryJson(): string;
}

declare global {
  interface Window {
    KavachAndroidBridge?: KavachAndroidBridgeInterface;
    kavachUpdateNativeTelemetry?: (payload: NativeTelemetryPayload) => void;
  }
}

export {};
