import { Modal, type ModalProps } from 'react-native';
import { useAppLock } from '../context/AppLockContext';

/**
 * A window of its own: full-screen photos, a calendar. The phone draws it above everything in the app, the
 * lock too, so a photo left open stayed readable on a locked Wayfare. While the app is locked or covered it
 * closes, and it is back once you unlock.
 */
export function AppModal({ visible, ...rest }: ModalProps) {
  const { covered } = useAppLock();
  return <Modal {...rest} visible={visible !== false && !covered} />;
}
