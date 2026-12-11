import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet, View } from 'react-native';

/** The church's live stream on a phone or tablet (HLS plays natively on iOS and Android). */
export function LivePlayer({ url }: { url: string }) {
  const player = useVideoPlayer({ uri: url, contentType: 'hls' }, (p) => {
    p.play();
  });
  return (
    <View style={styles.box}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls allowsPictureInPicture />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 12, overflow: 'hidden' },
});
