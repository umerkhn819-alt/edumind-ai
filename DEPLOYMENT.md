# Production on Vercel

The live projects in umerkhn819-alts-projects are separate CLI deployments.
Git pushes do not publish changes. Run each pair from the repository root
using the Vercel account that owns both projects. Release the API first.

```powershell
vercel link --cwd apps/api --project edumind-ai-api --yes
vercel deploy --cwd apps/api --prod
vercel link --cwd apps/web --project edumind-ai-web --yes
vercel deploy --cwd apps/web --prod
```

The API project holds the database, R2, Gemini and signing secrets in its
production environment. Keep the signing key stable. The web project sets
API_ORIGIN to https://edumind-ai-api-kappa.vercel.app and enables Corepack.
Both vercel.json files configure a 4 MiB document limit for Vercel.
Check https://edumind-ai-web-theta.vercel.app/api/v1/health after deploying.
Run migrations separately as described below when the schema changes.
Render is an alternative backend and is not used by the live deployment.

# Deploy EduMind AI

Use one reviewed Git revision for both services. Check `git status --short` first.
Include the app source, new components, package manifests and lockfiles in the release.
Keep local environment files and cloud credentials out of Git. Use separate resources for previews.

## Database

Use hosted PostgreSQL with pgvector support. Back up an existing database first.
On a new database run `CREATE EXTENSION IF NOT EXISTS vector;` as its owner
before the initial migration. The first revision already references vector columns.

In a trusted release shell, set DATABASE_URL explicitly to the intended database's
direct TLS connection URL. Verify the host and database name before continuing.
From apps/api run the following once per release, before deploying dependent code.

```sh
uv run --locked alembic current
uv run --locked alembic upgrade head
uv run --locked alembic current
uv run --locked alembic heads
```

Confirm the last two revisions match. Stop on failure. Coordinate incompatible
schema changes with downtime. The web process never runs migrations automatically.

## FastAPI on Render

Create a Blueprint from render.yaml at the repository root. Supply DATABASE_URL
with TLS enabled, R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID,
R2_SECRET_ACCESS_KEY and GEMINI_API_KEY in Render. Scope R2 access to the
private upload bucket. Keep the generated signing key stable across releases.
The Blueprint disables debug docs and cross-origin browser access.
Manually deploy the reviewed revision for subsequent releases.

Check /health and /api/v1/health over HTTPS. Require production, healthy and
database connected in the response. Check memory and cold starts on the free
instance with real document processing before inviting users.

## Next.js on Vercel

Import the repository with Root Directory set to apps/web, Next.js preset,
Node 24 and the checked-in pnpm lockfile. Use the package.json pnpm version
via Corepack and the standard build script. Set API_ORIGIN to the Render
HTTPS origin without /api/v1, credentials or query parameters. Leave
NEXT_PUBLIC_API_URL unset on Vercel. Rebuild after changing API_ORIGIN.
Use a separate API and database for untrusted preview builds.

The browser calls /api/v1 on the frontend domain. Next.js forwards requests
to FastAPI so login cookies and the readable CSRF cookie share the site origin.
Local development without API_ORIGIN retains the direct localhost API.
For CLI uploads run from apps/web with the matching project link.

## Release checks

Verify /api/v1/health through the frontend. Sign in with a test account,
refresh, create a course, upload a test document, check processing and streamed
tutor replies, then log out and verify protected access is denied. Test near
the intended upload limit and check provider timeouts. If checks fail, restore
the last compatible deployments and inspect logs before retrying. Plan database
recovery separately. Never automatically downgrade a live database.
