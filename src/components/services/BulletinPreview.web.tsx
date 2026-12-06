import { useState } from 'react';
import { View } from 'react-native';

/** The bulletin as it will print, scaled to the width of the screen (in a browser). */
export function BulletinPreview({ html }: { html: string }) {
  const [width, setWidth] = useState(0);
  // Two letter pages, 11 × 8.5 in at 96 px to the inch, with a gap and a margin around them.
  const pageW = 1056 + 24;
  const pageH = 816 * 2 + 24 * 3;
  const scale = width ? Math.min(1, width / pageW) : 0;
  const shown = html.replace('<body>', '<body class="screen" style="background:#e9e9e9;padding:12px">');
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ width: '100%', height: pageH * scale, overflow: 'hidden' }}>
      {scale ? (
        <iframe
          title="Bulletin preview"
          srcDoc={shown}
          style={{ width: pageW, height: pageH, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0' }}
        />
      ) : null}
    </View>
  );
}

export const canPreview = true;
