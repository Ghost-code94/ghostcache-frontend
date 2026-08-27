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
