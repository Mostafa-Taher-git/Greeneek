/**
 * Embedded Ed25519 public key for the application patch channel.
 *
 * Empty until a release signing keypair exists: the patch manager is inert
 * (fail closed) while this is empty. The corresponding private key must live
 * only in the `PATCH_SIGNING_KEY` GitHub Actions secret; never commit or log it.
 * A release build stamps this value from the secret's public half before
 * staging, so no runtime environment variable can override the trust root.
 */
export const PATCH_PUBLIC_KEY = ''

/** Dedicated rolling channel; the npm `v*` and desktop `desktop-v*` tags never serve patches. */
export const PATCH_CHANNEL_URL = ''
