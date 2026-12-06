import type { ReactElement, ReactNode } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { colors, spacing } from '../../theme';

interface Props<T> {
  data: readonly T[];
  renderItem: (item: T) => ReactElement;
  keyExtractor: (item: T) => string;
  /** Form fields, summary cards and status text shown above the rows. */
  header?: ReactNode;
  /** Shown when there are no rows. */
  empty?: ReactNode;
  /** Buttons and result cards shown below the rows. */
  footer?: ReactNode;
}

/**
 * Scrollable page whose rows are virtualized. Use it instead of Screen for any list that can
 * grow past a hundred rows, so only visible rows are rendered.
 */
export function ListScreen<T>({ data, renderItem, keyExtractor, header, empty, footer }: Props<T>) {
  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      data={data as T[]}
      renderItem={({ item }) => renderItem(item)}
      keyExtractor={keyExtractor}
      ListHeaderComponent={header ? <View style={styles.header}>{header}</View> : undefined}
      ListEmptyComponent={empty ? <View>{empty}</View> : undefined}
      ListFooterComponent={footer ? <View style={styles.footer}>{footer}</View> : undefined}
      ItemSeparatorComponent={Separator}
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xl * 3,
  },
  header: {
    gap: spacing.lg,
    marginBottom: spacing.lg,
  },
  footer: {
    gap: spacing.lg,
    marginTop: spacing.lg,
  },
  separator: {
    height: spacing.sm,
  },
});
