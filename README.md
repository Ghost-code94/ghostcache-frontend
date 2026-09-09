# ghostcache-frontend
ghostcache.app frontend

## Cloudflare Static Runtime

The production frontend is built as static Vite output and published to the
private `ghostcache-frontend-static` Cloudflare Worker. It has no public route
or `workers.dev` hostname. The public edge Worker in `ghostcache-edge` reaches
it through a Cloudflare service binding.

The `ghostcache-edge` edge Worker reaches this service exclusively through its
`FRONTEND_SERVICE` binding. There is no container origin or public fallback.

Before the application bundle runs, the page synchronously loads the edge
Worker's no-store `/runtime-config.js`. That single response selects the API
base, WebSocket base, and CSRF cookie name together. On the canonical hosts Fly
remains the safe default (`/api`, `/ws`, and `csrf_token`) so browser traffic
always passes through the edge proof boundary. A guarded edge promotion
changes the selected upstream to AWS and uses the isolated
`csrf_token_aws_dev` cookie without rebuilding this static Worker.
`aws-dev.ghostcache.app` always uses the AWS values. If the runtime script is
unavailable, the bundle's existing host-aware fallback preserves Fly for the
canonical hosts and AWS for the preview host. Do not set a global
`REACT_APP_API_URL` or `REACT_APP_WEBSOCKET_URL` in the static deployment
workflow because build-time overrides intentionally take precedence over the
edge selection.

Cloudflare deployment requires these GitHub Actions secrets in this repository:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` scoped to edit Workers in the same account as the edge
- `REACT_APP_STRIPE_PUBLISHABLE_KEY`

Pull requests run the test and production-build checks without deploying.
Changes pushed to `main` run the same checks and deploy the static Worker.

For a local configuration check:

```bash
npm run deploy:cloudflare:dry-run
```

## Ask AI API

Ask AI uses the supported `/api/chat` entry point. The retired Agent V1 thread
routes and `REACT_APP_AGENT_V1` build flag must not be restored; queued AAC
requests are admitted through `/api/chat` and returned to the UI as queued runs.

## E2EE messaging passkeys

Inbox and Connections share a collapsible **Messaging passkeys** panel when the signed-in
API reports `E2EE_PASSKEYS_ENABLED=true`. Password/Google login is unchanged:
these credentials unlock message encryption, not application login.

1. Choose **Set up with a passkey**. A new account gets a random X25519 messaging
   key in the browser; no new encryption passphrase or download is required.
2. Approve device verification and a working WebAuthn PRF assertion (setup can
   show two device prompts). The API atomically saves the first public key and
   passkey envelope after both proofs pass. Cancellation does not activate a
   new identity. Existing keys are reused, never silently replaced; a legacy
   encrypted key may need its old passphrase once.
3. The API emails a browser-generated recovery code to the verified account
   email. Email failure leaves the working passkey intact and offers a retry.
4. Use **Unlock messages** on this or another signed-in device, then decrypt
   conversations. The regular Decrypt action prefers the locally selected
   messaging passkey. **Use encryption passphrase** appears only for locally
   retained legacy passphrase material.

The passkey protects a random vault key which encrypts the existing X25519
private key. The API receives encrypted envelopes and public WebAuthn proofs;
the email-recovery delivery request additionally carries the recovery code.
PRF secrets are never serialized through `credential.toJSON()`, persisted, or
uploaded. Envelope metadata is authenticated and the restored private/public
pair and fingerprint are checked before local activation. First-time enrollment
publishes a public key; subsequent enrollment and passkey restore never rotate it.

Email recovery uses a random 256-bit secret, HKDF-SHA256 and AES-256-GCM to wrap
the same messaging key. **Recover with email code** fetches the account-scoped
encrypted backup using only the code's UUID; the secret is used locally and is
not uploaded again. Then add a passkey on the replacement device. Only encrypted
backup data is persisted; direct SMTP delivery bypasses the ordinary email outbox.
This is an explicit trust tradeoff: the API handles the code transiently and the
email provider/mailbox retains it. A code holder with the encrypted backup can
decrypt the key. Protect email with strong authentication; this is not a
server-blind recovery model. Replacing a code does not invalidate copies of the
old code and encrypted backup that have already been downloaded.

Passkey-encrypted envelopes remain accessible without a paid subscription;
the existing optional cloud-backup product is unchanged. Portable recovery
files can be imported from the panel, including without PRF support. Logout
still deletes local encrypted material. Recovery-file controls remain visible
when passkeys are disabled or capability discovery is unavailable. The synced
passkey plus its server envelope, the emailed code plus its server backup, or
a legacy recovery file plus its passphrase is needed after
logging in again. Creating a new passkey alone cannot recover an old key.
Another enrolled, working messaging passkey can approve removal of a lost
credential; choose it in the removal-approval selector. Removing a credential
does not erase copies of messaging keys already held by a device.

Browser support is checked at runtime and actual PRF derivation must succeed.
Target real-device testing on iPhone/Safari/Apple Passwords,
Mac/Safari/Apple Passwords, Android/Chrome/Google Password Manager, and Windows
with a PRF-capable browser/provider. Do not promise universal Windows Hello,
security-key transport, cross-device QR, or password-manager support.
Native Capacitor WebViews may need a separate native credential bridge; this
implementation does not add one or claim native-app certification.

Keep the API feature disabled until the jobs migration and API configuration
are deployed and the device matrix is tested. See the
[API rollout instructions](https://github.com/Ghost-code94/ghostcache-api#e2ee-messaging-passkeys-opt-in).
The first version preserves the existing one-local-receive-key model and does
not recover previously lost historical keys. Plaintext private keys exist in
application memory while unlocked; explicit lock, Inbox/Connections exit, inactivity
(five minutes), and logout lock them. Passkeys do not eliminate XSS risks.

## Android Build (Capacitor)

This project is configured to be packaged as an Android app with Capacitor.

### 1) Install dependencies

```bash
npm install
```

### 2) Set production API env vars

Create `.env.production` (or copy from `.env.android.example`) before building:

```bash
cp .env.android.example .env.production
```

Update values to your production backend.
Set `REACT_APP_WEB_ORIGIN` to your public web origin for OAuth redirect targets (for example `https://ghostcache.app`).

### 3) Build web assets and create Android project

```bash
npm run build:android
npm run cap:add:android
```

### 4) Sync latest web build into Android

```bash
npm run android:sync
```

If you want Android WebView to load your deployed site directly (recommended when relying on cookie/OAuth flows), use:

```bash
npm run android:sync:hosted
```

### 5) Open Android Studio and produce release

```bash
npm run android:open
```

In Android Studio:
- `Build > Generate Signed Bundle / APK`
- choose `Android App Bundle (AAB)` for Play Store, or `APK` for direct install.

### Daily update cycle after app changes

```bash
npm run android:sync
npm run android:open
```
