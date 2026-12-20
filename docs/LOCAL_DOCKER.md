# Local Docker development

`docker compose up -d --build` starts four containers on the `cleaning_platform_net` network:

| Service | Container | Image | Host address | Container listen |
| --- | --- | --- | --- | --- |
| `postgres` | `cleaning-platform-postgres` | `cleaning-platform-postgres:17.12` | `127.0.0.1:${POSTGRES_HOST_PORT}` | `5432` |
| `api` | `cleaning-platform-api` | `cleaning-platform-api:development` | `0.0.0.0:${API_HOST_PORT}` | `0.0.0.0:3001` |
| `worker` | `cleaning-platform-worker` | `cleaning-platform-worker:development` | not published | `0.0.0.0:3002` |
| `pwa` | `cleaning-platform-pwa` | `cleaning-platform-pwa:development` | `0.0.0.0:${PWA_HOST_PORT}` | `0.0.0.0:5173` |

PostgreSQL stays on the official `postgres:17.12` image. The named volume `cleaning_platform_postgres_data` is not removed by `docker compose down`.

The API uses `app_api`. The worker uses `app_worker`. Neither receives the bootstrap administrator password. Local Docker serves the PWA over HTTPS so a phone browser can use the camera. The browser then calls the API and photograph storage through that same HTTPS origin. Vite proxies those requests to the API and Azurite on the Docker network. Inside the Docker network the API host name is `api` and the database host name is `postgres`.

Passwords stay in the local `.env` file. They are passed into the API and worker process environments when the containers start. They are not written into Docker image layers.

## Start and stop

From the repository root:

```powershell
docker compose up -d --build
```

`pnpm dev:up` runs that same command. `pnpm db:up` starts only `postgres`.

Stop the containers and keep the database volume:

```powershell
docker compose down
```

`pnpm dev:down` and `pnpm db:down` do the same. Do not add `-v`.

## Logs, restart, and rebuild

```powershell
docker compose logs -f api
docker compose logs -f worker
docker compose logs -f pwa
docker compose logs -f postgres

docker compose restart api
docker compose up -d --build --no-deps api
docker compose up -d --build --no-deps worker
docker compose up -d --build --no-deps pwa
```

`--no-deps` rebuilds one application image without recreating PostgreSQL. Source edits under `apps/backend/src`, `apps/worker/src`, and `apps/frontend/src` are mounted into the containers, so those edits do not need an image rebuild. Rebuild when a dependency, Dockerfile, or lockfile changes.

## Database commands

Run these from the host. They use the published PostgreSQL port and the existing role scripts. They do not run inside the API or worker containers.

```powershell
pnpm db:provision-roles
pnpm db:migrate
pnpm db:generate
```

`pnpm db:migrate` uses `DIRECT_DATABASE_URL` and the `app_migrator` login. The API and worker do not use that login.

## Local HTTPS

Phone camera access requires HTTPS. Generate the local certificate before starting the PWA:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ./infrastructure/local-https/generate-certs.ps1
```

The certificate covers `localhost`, `127.0.0.1`, and the current LAN IPv4 addresses. The private key stays in `infrastructure/local-https/certs` and is not committed. Re-run the script if the LAN address changes.

## Open the applications

- PWA: `https://127.0.0.1:5173/` when `PWA_HOST_PORT` is `5173`. A phone on the same Wi-Fi can use this computer's LAN address, for example `https://192.168.1.68:5173/`. The browser will warn that the local certificate is not trusted. Accept that warning for this development certificate, then allow the camera when the scanner asks. The page calls the API and photograph storage on the same HTTPS origin.
- API health: `http://127.0.0.1:3001/health` when `API_HOST_PORT` is `3001`. A healthy response is `{"status":"ok","service":"backend","database":"ok"}`. The database field means `app_api` and `app_public_report` each ran `SELECT 1`. HTTP 503 means the process is up and that probe failed. The response has no tenant rows and no connection string.
- Worker health is checked inside the container: `docker compose exec worker node -e "fetch('http://127.0.0.1:3002/health').then(async (response) => console.log(response.status, await response.text()))"`. Its database field covers the `app_worker` pool only.

## Environment variables

| Name | Used by | Purpose |
| --- | --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | `postgres` | Bootstrap administrator and database name. Not an application login. |
| `POSTGRES_HOST_PORT` | host | Published database port. This machine uses `5433` because `5432` is already taken. |
| `POSTGRES_API_PASSWORD` | `api` | Password for `app_api`, passed as `DB_PASSWORD`. |
| `POSTGRES_PUBLIC_REPORT_PASSWORD` | `api` | Password for the separate `app_public_report` pool, passed as `PUBLIC_REPORT_DB_PASSWORD`. |
| `POSTGRES_WORKER_PASSWORD` | `worker` | Password for `app_worker`, passed as `DB_PASSWORD`. The worker does not receive the other role passwords. |
| `POSTGRES_REPORTING_PASSWORD` | reporting process | Password for `app_reporting`. Not passed to the API, worker, or PWA. |
| `APP_ENV` | `api`, `worker` | `development` or `production`. Development accepts only a Stripe test key. Production accepts only a live key and rejects the sandbox price ids. |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_BASIC`, `STRIPE_PRICE_BUSINESS`, `STRIPE_PRICE_PROFESSIONAL`, `STRIPE_PORTAL_CONFIGURATION_ID` | `api` | Stripe settings. The worker and the PWA do not receive them. |
| `INVITATION_LIFETIME_SECONDS`, `EMAIL_VERIFICATION_LIFETIME_SECONDS`, `PASSWORD_RESET_LIFETIME_SECONDS`, `PHOTO_MAX_ATTACHMENTS`, `IMAGE_OUTPUT_MAX_EDGE_PX`, `IMAGE_OUTPUT_WEBP_QUALITY_PERCENT`, `IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT`, `UPLOAD_AUTHORISATION_SECONDS`, `DOWNLOAD_AUTHORISATION_SECONDS` | `api` | Positive whole numbers. `PHOTO_MAX_ATTACHMENTS` is 1, 2, or 3. |
| `ATTACHMENT_MAX_BYTES`, `IMAGE_MAX_DECODED_PIXELS` | `api`, `worker` | Positive whole numbers. |
| `PENDING_UPLOAD_SECONDS`, `ORPHAN_BLOB_GRACE_SECONDS` | `worker` | Positive whole seconds. |
| `UPLOAD_TOKEN_SIGNING_KEY` | `api` | Optional until public photograph upload. Never sent to the PWA. |
| `AZURITE_ACCOUNT_NAME`, `AZURITE_ACCOUNT_KEY` | `api`, `worker` | Development only. Production refuses to start when either is set. |
| `API_HOST_PORT`, `PWA_HOST_PORT` | host | Published application ports. |
| `VITE_API_BASE_URL` | `pwa` | Browser-facing address. Local HTTPS uses the PWA origin, and Vite proxies API calls. |
| `STORAGE_PUBLIC_BLOB_ENDPOINT` | `api`, `worker` | Browser-facing photograph address. Local HTTPS uses the PWA origin and the `/devstoreaccount1` path. |

`DB_HOST` is `postgres`, `DB_PORT` is `5432`, and `DB_NAME` is the database name. Those values are set by Compose for the API and worker.

## Troubleshooting

- Port `5173` or `3001` is already in use. Stop the host process, or change `PWA_HOST_PORT` or `API_HOST_PORT` in `.env`.
- The PWA container exits or the scanner still says camera scanning is not available. Generate the local certificate, then recreate the PWA. Open the HTTPS address, not the old HTTP address.
- The phone camera still does not start after the HTTPS warning is accepted. Confirm the address bar shows `https://` and that the certificate includes the LAN address printed by the generate script.
- The API or worker restarts and the log says `DB_USER must be app_api` or `app_worker`. The Compose service is pointing at the wrong role. Do not put `cleaning_platform_admin` in `DB_USER`.
- The API or worker cannot reach PostgreSQL. `GET /health` returns HTTP 503 and `"database":"unavailable"`. Wait until `docker compose ps` shows `postgres` as healthy, then run `pnpm db:provision-roles` if the role passwords in `.env` have not been applied.
- A source edit does not appear. The file must be under the mounted `src` directory. The API and worker poll that directory once a second, and Vite polls when `CHOKIDAR_USEPOLLING=1`, because Docker Desktop on Windows does not deliver file-change events into the container. Dependency changes need `docker compose up -d --build --no-deps <service>`.
- `docker compose down -v` deletes `cleaning_platform_postgres_data`. Do not use `-v` for a normal stop.
