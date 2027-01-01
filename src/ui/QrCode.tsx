/**
 * QrCode.tsx: draws a QR code with react-native-svg.
 * The "qrcode" library does the maths (which squares are black);
 * we just draw those squares as one SVG path.
 */
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import QRCode from 'qrcode';

export function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const { path, count } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = qr.modules.size;
    let d = '';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (qr.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`; // one black square
      }
    }
    return { path: d, count: n };
  }, [value]);

  const quiet = 2; // white border around the code, scanners need it
  const total = count + quiet * 2;
  return (
    <Svg width={size} height={size} viewBox={`${-quiet} ${-quiet} ${total} ${total}`}>
      <Rect x={-quiet} y={-quiet} width={total} height={total} fill="#fff" />
      <Path d={path} fill="#0E0E1A" />
    </Svg>
  );
}

/**
 * The address players open to join. On the web it's this site's own address
 * (so it works on Vercel, localhost, anywhere). On a native phone there is no
 * website address, so set EXPO_PUBLIC_APP_URL if you want a QR there too.
 */
export function joinUrl(code: string): string | null {
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    return `${window.location.origin}/join/${code}`;
  }
  const base = process.env.EXPO_PUBLIC_APP_URL;
  return base ? `${base.replace(/\/$/, '')}/join/${code}` : null;
}
