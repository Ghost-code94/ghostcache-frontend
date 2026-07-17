# ghostcache-frontend
ghostcache.app frontend

## Cloudflare Static Runtime

The production frontend is built as static Vite output and published to the
private `ghostcache-frontend-static` Cloudflare Worker. It has no public route
or `workers.dev` hostname. The public edge Worker in `ghostcache-nginx` reaches
it through a Cloudflare service binding.

The deployment order matters only for the initial cutover:

1. Run `Deploy frontend assets to Cloudflare` in this repository.
2. Deploy the `ghostcache-nginx` Worker with its `FRONTEND_SERVICE` binding.
3. Validate browser routes, authentication, WebSockets, and missing assets.
4. Keep the Fly frontend available during the rollback window.

Cloudflare deployment requires these GitHub Actions secrets in this repository:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` scoped to edit Workers in the same account as the edge
- `REACT_APP_STRIPE_PUBLISHABLE_KEY`

Normal pushes to `main` deploy the static Worker. The former Docker/Fly path is
retained as a manual rollback by running `Build (React)` with
`deploy_fly_rollback=true`.

For a local configuration check:

```bash
npm run deploy:cloudflare:dry-run
```

## Agent V1 Flag

To use the streaming Agent V1 UI path in Ask AI:

- `REACT_APP_AGENT_V1=true`

Example:

```bash
export REACT_APP_AGENT_V1=true
```

When this flag is not set (or set to `false`), the frontend uses the legacy `/api/chat` flow.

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
