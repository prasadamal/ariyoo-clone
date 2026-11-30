import { AuthScreen } from '../src/features/auth/AuthScreen';

/** Sign-up: the same welcome screen as sign-in ("Continue with Google" makes the account). */
export default function RegisterScreen() {
  return <AuthScreen initial="signup" />;
}
