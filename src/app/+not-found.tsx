/** Unknown address -> go back to the home screen. */
import { Redirect } from 'expo-router';

export default function NotFound() {
  return <Redirect href="/" />;
}
