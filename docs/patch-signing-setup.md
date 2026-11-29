# Patch channel signing key setup (owner action required)

The patch channel is implemented but deliberately inert: `PATCH_PUBLIC_KEY` in
`apps/desktop/src/patch-key.js` is empty and `gh secret list` shows no
`PATCH_SIGNING_KEY`. No private key or signature has been generated or faked.

To enable the channel, the owner must create the keypair **offline** and store
only the private half in GitHub Actions. Run these on a trusted machine, not in
CI and not in this repository:

```sh
# 1. Generate an Ed25519 keypair in a temporary directory outside the repo.
tmp=$(mktemp -d)
openssl genpkey -algorithm ed25519 -out "$tmp/patch-private.pem"
openssl pkey -in "$tmp/patch-private.pem" -pubout -outform DER \
  | xxd -p -c 256 > "$tmp/patch-public.hex"

# 2. Store the private key as an Actions secret (never in a file in the repo).
gh secret set PATCH_SIGNING_KEY --repo Mostafa-Taher-git/Greeneek < "$tmp/patch-private.pem"

# 3. Print the public key in base64 for the release build to stamp into the app.
openssl pkey -in "$tmp/patch-private.pem" -pubout -outform DER | base64 -w0
echo

# 4. Delete the temporary files.
rm -rf "$tmp"
```

Then:

1. Put the base64 public key into the release build as `PATCH_PUBLIC_KEY` in
   `apps/desktop/src/patch-key.js` (DER hex is also accepted by the verifier;
   the embedded constant is currently hex).
2. Set `PATCH_CHANNEL_URL` to the HTTPS URL of the test channel, e.g.
   `https://github.com/Mostafa-Taher-git/Greeneek/releases/download/desktop-patches-test/channel.json`.
3. Cut a new desktop version (the embedded key cannot be patched).
4. Run `Patch release` with `channel=test`, `dry_run=false` only after acceptance.

Until these steps are complete the channel fails closed: every patch is
rejected, no overlay is applied, and the bundled application runs unchanged.
