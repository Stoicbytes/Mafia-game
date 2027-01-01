/** /join/KQ7M -> opened by scanning the host's QR code: the code is already filled in. */
import { useLocalSearchParams } from 'expo-router';
import { JoinScreen } from '../../screens/JoinScreen';

export default function JoinWithCode() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <JoinScreen initialCode={code ?? ''} />;
}
