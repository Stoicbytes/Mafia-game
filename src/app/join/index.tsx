/** /join -> type the code by hand (also still accepts the old /join?code=KQ7M links). */
import { useLocalSearchParams } from 'expo-router';
import { JoinScreen } from '../../screens/JoinScreen';

export default function JoinPage() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return <JoinScreen initialCode={code ?? ''} />;
}
