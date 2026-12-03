import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useToast } from '../../context/ToastContext';
import { persistCoverPhoto } from '../../lib/media';
import { useAppTheme } from '../../theme';
import { Icon } from '../../ui/Icon';
import { pickPhotos } from './photoPicker';
import { userMessage } from '../../lib/userMessage';

/** Choose, change or remove a journey's cover photo. The photo stays on this phone. */
export function CoverPicker({ value, onChange, fallback }: { value: string | null; onChange: (uri: string | null) => void; fallback?: number }) {
  const { colors } = useAppTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const [photo] = await pickPhotos(false);
      if (photo) onChange(await persistCoverPhoto(photo.uri, photo));
    } catch (e) {
      toast(userMessage(e, 'Could not add the cover photo'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '600' }}>Cover photo</Text>
      <Pressable
        onPress={choose}
        accessibilityRole="button"
        accessibilityLabel={value ? 'Change the cover photo' : 'Add a cover photo'}
        style={{ height: 130, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}
      >
        {value ? (
          <Image source={{ uri: value }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
        ) : fallback ? (
          // No photo of its own: the journey shows its default photo, so show that here too.
          <>
            <Image source={fallback} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
            <View style={{ position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Icon name="image-plus" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>Default photo · tap to use your own</Text>
            </View>
          </>
        ) : (
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Icon name="image-plus" size={30} color={colors.muted} />
            <Text style={{ color: colors.muted }}>Add a cover photo</Text>
          </View>
        )}
      </Pressable>
      {value ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Button compact icon="image-edit-outline" onPress={choose} loading={busy}>
            Change
          </Button>
          <Button compact icon="delete-outline" textColor={colors.danger} onPress={() => onChange(null)}>
            Remove
          </Button>
        </View>
      ) : null}
    </View>
  );
}
