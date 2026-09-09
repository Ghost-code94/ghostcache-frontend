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

Inbox and Connections share a collapsible **Messaging passkeys** panel.
Password/Google sign-in is unchanged: these passkeys unlock messages, not login.

1. Choose **Set up with a passkey** and approve device verification. The browser
   generates a random X25519 key and uses WebAuthn PRF to protect it; enrollment
   can show two device prompts.
2. The API verifies both proofs and atomically saves the public key and encrypted
   passkey envelope. Cancellation cannot publish a partial messaging identity.
3. A browser-generated recovery code is emailed to the verified account address.
   Failed email delivery leaves the working passkey intact and offers a retry.
4. Unlock with the passkey, or use **Recover with email code** and add a passkey
   on a replacement device. Adding another passkey preserves the current key.

This revision accompanies the explicitly authorized, one-time reset of messaging
for all accounts. Apply jobs migration `V20260909002__e2ee_clean_slate.sql` before
deploying the API and frontend. Generation-2 browser keys use the `e2ee:g2:`
namespace, so pre-reset cached keys do not block fresh setup. No pre-reset
passphrase, recovery code or backup is required. Old ciphertext is not
decryptable with the new keys; historical server message/public-key rows remain.
The reset does not delete credentials from users' device/password managers.

**Backup & recovery files** provides download, cloud save, and restore.
Optional files use a backup passphrase; this is not a prerequisite for passkey
setup. Cloud storage retains its Starter-or-higher entitlement. File recovery,
passkey envelopes and email recovery remain available to free accounts.
The UI accepts generation-2 recovery files only. Email recovery uses a random
256-bit secret with HKDF-SHA256/AES-256-GCM and retrieves the encrypted envelope
by UUID; redemption never uploads the secret. The delivery request does carry
the code to the API, which sends directly through SMTP without storing the
plaintext code/body in the database or ordinary email outbox. The API handles
the secret transiently and the mailbox/provider retains it: anyone with the
code and encrypted envelope can recover the key. This is not server-blind
recovery. Replacing a code cannot invalidate copies already downloaded.

PRF output, vault keys and messaging private keys are never uploaded. Public
proof fields are explicitly serialized, envelope metadata is authenticated,
and restored private/public pairs and fingerprints are checked. Browser support
is checked at runtime and actual PRF derivation must succeed. Test on
iPhone/Mac Safari with Apple Passwords, Android Chrome with Google Password
Manager, and chosen Windows browser/providers; OS passkey support alone does
not prove PRF support. Capacitor WebViews may require a native credential bridge.

Explicit lock, Inbox/Connections exit, five-minute inactivity and logout lock
in-memory private keys. Logout purges account-scoped material in both key
namespaces. Passkeys do not eliminate XSS risks. See the
[API rollout instructions](https://github.com/Ghost-code94/ghostcache-api#e2ee-messaging-passkeys-opt-in).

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
