/** Give the person a file: downloaded in a browser, or the share sheet on a phone (Files, Drive, email). */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export async function saveFile(name: string, body: Uint8Array | string, mimeType: string, UTI: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([body as BlobPart], { type: mimeType }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(body);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle: name });
}
