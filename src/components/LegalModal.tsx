import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { BottomSheet, SheetDivider } from './BottomSheet';
import {
  SlidingSegmentedControl,
  type SegmentedOption,
} from './SlidingSegmentedControl';

export type LegalTabKey = 'terms' | 'privacy' | 'disclaimers';

export interface LegalModalProps {
  visible: boolean;
  initialTab?: LegalTabKey;
  onClose: () => void;
}

const LEGAL_TABS: readonly SegmentedOption<LegalTabKey>[] = [
  { key: 'terms', label: 'Terms' },
  { key: 'privacy', label: 'Privacy' },
  { key: 'disclaimers', label: 'Disclaimers' },
];

interface LegalSection {
  heading: string;
  body: string;
}

const TERMS_SECTIONS: readonly LegalSection[] = [
  {
    heading: 'Personal & Store Use License',
    body: 'TindaPOS is licensed for personal and sari-sari or small retail store use to help you track products, stock levels, and daily sales on your Android device.',
  },
  {
    heading: 'Your Local Data & Backups',
    body: 'All store records are saved directly on your phone. You are responsible for regularly saving backups (.db or .csv) in Settings so your records stay safe if your phone is lost, reset, or damaged.',
  },
  {
    heading: 'Provided "As-Is"',
    body: 'TindaPOS is provided "as-is" without warranties of any kind. You are responsible for double-checking item prices, totals, change amounts, and store records. The developers are not liable for lost data, pricing mistakes, or business losses.',
  },
];

const PRIVACY_SECTIONS: readonly LegalSection[] = [
  {
    heading: '100% Local & Offline-First',
    body: 'All products, sales receipts, stock history, PIN lock hashes, and uploaded payment QR images stay strictly on your device in local storage. Nothing is uploaded to any cloud server.',
  },
  {
    heading: 'Zero Data Collection or Tracking',
    body: 'TindaPOS collects zero personal information, shows no ads, and runs no third-party analytics, crash trackers, or background telemetry.',
  },
  {
    heading: 'Manual Internet Use Only',
    body: 'TindaPOS only connects to the internet when you manually tap Check Update in Settings to look for a newer release on GitHub. Normal daily POS and inventory use works 100% offline.',
  },
  {
    heading: 'Philippine Data Privacy Act (RA 10173)',
    body: 'In line with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), your data remains fully under your control on your own device. You can view, export via Backup, or permanently erase all store records anytime using Clear All Data.',
  },
];

const DISCLAIMER_SECTIONS: readonly LegalSection[] = [
  {
    heading: 'E-Wallet & QR Payments',
    body: 'TindaPOS only displays the payment QR image you upload. It does not process, hold, or verify GCash, Maya, or QRPh transfers. Always confirm that payment has arrived in your own e-wallet app before tapping Paid.',
  },
  {
    heading: 'Not a BIR-Accredited POS',
    body: 'TindaPOS is an internal store sales and inventory tracker. It is not a BIR-accredited Point-of-Sale system and does not issue official tax receipts or sales invoices.',
  },
  {
    heading: 'Restock Suggestions',
    body: 'On-device AI restock predictions are estimates calculated from your past sales history. They are meant as helpful guides only and are not guaranteed sales or purchasing advice.',
  },
];

export function LegalModal({
  visible,
  initialTab = 'terms',
  onClose,
}: LegalModalProps) {
  if (!visible) {
    return null;
  }
  return (
    <LegalModalInner
      key={initialTab}
      initialTab={initialTab}
      onClose={onClose}
    />
  );
}

function LegalModalInner({
  initialTab,
  onClose,
}: {
  initialTab: LegalTabKey;
  onClose: () => void;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [activeTab, setActiveTab] = useState<LegalTabKey>(initialTab);

  const sections =
    activeTab === 'privacy'
      ? PRIVACY_SECTIONS
      : activeTab === 'disclaimers'
        ? DISCLAIMER_SECTIONS
        : TERMS_SECTIONS;

  return (
    <BottomSheet visible title="Legal" onClose={onClose}>
      <View style={styles.body}>
        <SlidingSegmentedControl
          options={LEGAL_TABS}
          selectedKey={activeTab}
          variant="sheet"
          onSelect={setActiveTab}
        />

        <View style={styles.sectionList}>
          {sections.map((sec, idx) => (
            <View key={sec.heading} style={styles.sectionBlock}>
              {idx > 0 ? <SheetDivider /> : null}
              <Text style={styles.heading}>{sec.heading}</Text>
              <Text style={styles.paragraph}>{sec.body}</Text>
            </View>
          ))}
        </View>
      </View>
    </BottomSheet>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    body: {
      gap: 16,
      paddingBottom: 8,
    },
    sectionList: {
      gap: 14,
    },
    sectionBlock: {
      gap: 6,
    },
    heading: {
      fontSize: 14.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      marginTop: 2,
    },
    paragraph: {
      fontSize: 13.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      lineHeight: 20,
    },
  });
}
