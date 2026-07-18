# ghostcache-frontend
ghostcache.app frontend

## Cloudflare Static Runtime

The production frontend is built as static Vite output and published to the
private `ghostcache-frontend-static` Cloudflare Worker. It has no public route
or `workers.dev` hostname. The public edge Worker in `ghostcache-nginx` reaches
it through a Cloudflare service binding.

The `ghostcache-nginx` edge Worker reaches this service exclusively through its
`FRONTEND_SERVICE` binding. There is no container origin or public fallback.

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


## Local Frontend Container

Production frontend delivery is Cloudflare Worker based; this container is only for local development checks before pushing.

From this repository:

```bash
docker build -f Dockerfile.local -t ghostcache-frontend-local .
docker run --rm -it \
  -p 3000:3000 \
  -e REACT_APP_API_URL=http://localhost:8080/api \
  -e REACT_APP_WEBSOCKET_URL=ws://localhost:8080/ws \
  -v "$PWD":/app \
  -v ghostcache_frontend_node_modules:/app/node_modules \
  ghostcache-frontend-local
```

If you are using the local orchestration workspace compose file, run this from the workspace root instead:

```bash
docker compose up -d --build frontend
```

Then open `http://localhost:3000`.

Useful pre-push checks inside the container:

```bash
docker compose exec -T frontend npm test -- --run
docker compose exec -T frontend npm run build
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
