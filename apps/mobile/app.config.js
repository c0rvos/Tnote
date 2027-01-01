const ios = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
module.exports = {
  name: "Tnote",
  slug: "tnote",
  icon: "./icon.png",
  scheme: "tnote",
  version: require("./package.json").version,
  userInterfaceStyle: "automatic",
  backgroundColor: "#000000",
  splash: { backgroundColor: "#000000" },
  ios: {
    bundleIdentifier: "app.tnote.journal",
    supportsTablet: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    versionCode: 5,
    package: "app.tnote.journal",
    allowBackup: false,
    blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW"],
  },
  plugins: [
    "expo-sqlite",
    "expo-secure-store",
    "expo-document-picker",
    [
      "expo-image-picker",
      {
        photosPermission: "Attach a screenshot to your trade.",
        microphonePermission: false,
        cameraPermission: false,
      },
    ],
    ...(ios
      ? [
          [
            "@react-native-google-signin/google-signin",
            { iosUrlScheme: ios.split(".").reverse().join(".") },
          ],
        ]
      : []),
  ],
};
