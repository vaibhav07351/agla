import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CityIndex, StationSearchHit } from '@/features/cities/types';
import { useStationSearch } from '@/features/map/hooks/use-station-search';
import { haptic } from '@/shared/feedback/haptics';
import { useLanguage, useT } from '@/shared/i18n/LanguageProvider';
import { BottomSheet } from '@/shared/ui/BottomSheet';
import { SegmentedTabs } from '@/shared/ui/SegmentedTabs';
import { TextField } from '@/shared/ui/TextField';
import { useStyles } from '@/theme/ThemeProvider';
import { TOUCH_TARGET, fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

export type PickRole = 'origin' | 'destination';

interface StationSearchSheetProps {
  readonly visible: boolean;
  readonly role: PickRole;
  readonly index: CityIndex;
  readonly onChangeRole: (role: PickRole) => void;
  readonly onPick: (role: PickRole, hit: StationSearchHit) => void;
  readonly onClose: () => void;
}

/**
 * Searchable English/Hindi station picker modal for choosing boarding ("From")
 * and destination ("To") stations.
 */
export function StationSearchSheet({
  visible,
  role,
  index,
  onChangeRole,
  onPick,
  onClose,
}: StationSearchSheetProps): ReactNode {
  const styles = useStyles(makeStyles);
  const t = useT();
  const { lang } = useLanguage();
  const [query, setQuery] = useState('');
  const hits = useStationSearch(index, query, lang);

  const otherLang = lang === 'en' ? 'hi' : 'en';

  return (
    <BottomSheet visible={visible} title={t('search.title')} onClose={onClose}>
      <SegmentedTabs
        value={role}
        onChange={onChangeRole}
        items={[
          { key: 'origin', label: t('search.tabFrom') },
          { key: 'destination', label: t('search.tabTo') },
        ]}
      />
      <TextField
        label={t('search.label')}
        placeholder={t('search.placeholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
      />
      {hits.length === 0 ? (
        <Text style={styles.empty}>{t('search.noResults')}</Text>
      ) : (
        <View style={styles.list}>
          {hits.map((hit) => (
            <Pressable
              key={hit.stationId}
              accessibilityRole="button"
              onPress={() => {
                haptic('tap');
                setQuery('');
                onPick(role, hit);
              }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={[styles.dot, { backgroundColor: hit.line.color }]} />
              <View style={styles.rowText}>
                <Text style={styles.stationName} numberOfLines={1}>
                  {hit.station.name[lang]}
                </Text>
                <Text style={styles.subLine} numberOfLines={1}>
                  {hit.station.name[otherLang]} · {hit.line.name[lang]}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </BottomSheet>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    list: {
      gap: spacing.xs,
    },
    row: {
      minHeight: TOUCH_TARGET + 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.card,
    },
    pressed: {
      opacity: 0.75,
    },
    dot: {
      width: 12,
      height: 12,
      borderRadius: radii.pill,
    },
    rowText: {
      flex: 1,
      gap: 1,
    },
    stationName: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    subLine: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
    empty: {
      fontFamily: fonts.body,
      fontSize: typeScale.body,
      color: c.textMuted,
      textAlign: 'center',
      paddingVertical: spacing.md,
    },
  });
