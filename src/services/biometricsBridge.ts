import * as LocalAuthentication from 'expo-local-authentication';

export interface BiometricCapability {
  hasHardware: boolean;
  isEnrolled: boolean;
  available: boolean;
  label: string;
}

export async function getBiometricCapabilityAsync(): Promise<BiometricCapability> {
  try {
    const [hasHardware, isEnrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);

    const hasFingerprint = types.includes(
      LocalAuthentication.AuthenticationType.FINGERPRINT
    );
    const hasFace = types.includes(
      LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION
    );
    const label = hasFingerprint
      ? 'Fingerprint'
      : hasFace
        ? 'Face Unlock'
        : 'Biometrics';

    return {
      hasHardware,
      isEnrolled,
      available: hasHardware && isEnrolled,
      label,
    };
  } catch {
    return {
      hasHardware: false,
      isEnrolled: false,
      available: false,
      label: 'Biometrics',
    };
  }
}

export async function promptBiometricUnlockAsync(
  promptMessage = 'Unlock TindaPOS Owner Controls'
): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      promptSubtitle: 'Verify store owner identity locally',
      cancelLabel: 'Use PIN',
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}
