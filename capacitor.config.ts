import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "in.travelgenie.app",
  appName: "Travel Genie",
  webDir: "web/dist",
  android: {
    path: "mobile/android",
    allowMixedContent: process.env.LOCAL_ANDROID === "1",
  },
  server: {
    androidScheme: process.env.LOCAL_ANDROID === "1" ? "http" : "https",
    cleartext: process.env.LOCAL_ANDROID === "1",
  },
  plugins: {
    SplashScreen: { launchAutoHide: true, backgroundColor: "#006654" },
  },
};
export default config;
