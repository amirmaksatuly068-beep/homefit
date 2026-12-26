/** Public links shown in the app (landing page, profile). */
export const SITE_URL = 'https://homefit-ai-coach.netlify.app';
export const REPO_URL = 'https://github.com/amirmaksatuly068-beep/homefit';
export const PRIVACY_URL = `${REPO_URL}/blob/main/docs/privacy.md`;
/** The Android app: the latest GitHub release always carries the file under this name (control panel → «Собрать APK»). */
export const APK_URL = `${REPO_URL}/releases/latest/download/homefit.apk`;
/**
 * Switched on once the first APK is published, so nobody sees a broken download link.
 * The control panel sets the GitHub variable EXPO_PUBLIC_APK_READY=1 after uploading the release.
 */
export const APK_READY = process.env.EXPO_PUBLIC_APK_READY === '1';
