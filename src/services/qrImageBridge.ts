import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

const MAX_QR_DIMENSION = 720;

/**
 * Opens the phone gallery with 1:1 square cropping, resizes the selected QR image
 * to a sharp 720px PNG for instantaneous rendering, and saves a permanent offline
 * copy inside the app's local document directory.
 */
export async function pickAndSaveStoreQrImageAsync(
  previousUri?: string | null
): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  let sourceUri = asset.uri;

  // Downscale large screenshots while preserving crisp PNG QR modules
  try {
    const context = ImageManipulator.manipulate(asset.uri);
    const shouldResize =
      (asset.width && asset.width > MAX_QR_DIMENSION) ||
      (asset.height && asset.height > MAX_QR_DIMENSION);

    if (shouldResize) {
      if ((asset.width ?? 0) >= (asset.height ?? 0)) {
        context.resize({ width: MAX_QR_DIMENSION });
      } else {
        context.resize({ height: MAX_QR_DIMENSION });
      }
    }

    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: 0.88,
      format: SaveFormat.PNG,
    });
    sourceUri = saved.uri;
  } catch {
    // Fall back to the cropped asset URI if native manipulation is unavailable
  }

  // Persist into permanent app document storage so it works 100% offline forever
  const destFile = new File(Paths.document, `store_qr_${Date.now()}.png`);
  try {
    const srcFile = new File(sourceUri);
    await srcFile.copy(destFile);
    if (previousUri && previousUri !== destFile.uri) {
      await deleteLocalQrImageAsync(previousUri);
    }
    return destFile.uri;
  } catch {
    return sourceUri;
  }
}

/**
 * Safely deletes a previously saved local store QR image inside the app sandbox.
 */
export async function deleteLocalQrImageAsync(
  uri?: string | null
): Promise<void> {
  if (!uri) return;
  try {
    const docUri = Paths.document.uri;
    if (!uri.startsWith(docUri)) return;
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup
  }
}
