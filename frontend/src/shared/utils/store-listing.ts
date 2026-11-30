import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

/** The app's own package id, from the build config (never from user input). */
function packageId(): string {
  return Constants.expoConfig?.android?.package ?? 'app.agla';
}

/** Open this app's Play Store page: the Play app when installed, else the web page. */
export async function openStoreListing(): Promise<void> {
  const id = encodeURIComponent(packageId());
  const web = `https://play.google.com/store/apps/details?id=${id}`;
  if (Platform.OS === 'android') {
    const market = `market://details?id=${id}`;
    if (await Linking.canOpenURL(market)) {
      await Linking.openURL(market);
      return;
    }
  }
  await Linking.openURL(web);
}
