import { Asset } from 'expo-asset';
import { Platform } from 'react-native';

/** Read a bundled data file (.book / .cmt / .dat — JSON inside) as text. */
export async function readAssetText(mod: number): Promise<string> {
  const asset = Asset.fromModule(mod);
  if (Platform.OS === 'web') return (await fetch(asset.uri)).text();
  await asset.downloadAsync();
  const { File } = await import('expo-file-system');
  return new File(asset.localUri ?? asset.uri).text();
}

export async function readAssetJSON<T>(mod: number): Promise<T> {
  return JSON.parse(await readAssetText(mod)) as T;
}
