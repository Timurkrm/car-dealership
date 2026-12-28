# Local infrastructure

`compose.yaml` at repository root starts PostGIS, Redis and MinIO. Host ports
bind only to loopback. Named volumes persist across `infra:down`; never use
`down -v` unless you intend to erase that environment's data.

Run `npm run env:init`, then `npm run infra:up`. Test infrastructure uses
`.env.test`, alternate ports, and the separate `marketplace-test` project.
Bucket initialization is idempotent and keeps objects private. These containers
and MinIO root credentials are for local development only; production requires
managed credentials, least-privilege bucket access and a deployment plan.

MinIO Community is no longer maintained ([upstream status](https://github.com/minio/minio)).
Compose builds the [server and client](minio/Dockerfile) for Linux amd64 or arm64.
The first build needs access to Alpine and the upstream GitHub releases for
[MinIO](https://github.com/minio/minio/releases/tag/RELEASE.2025-09-07T16-13-09Z)
and [mc](https://github.com/minio/mc/releases/tag/RELEASE.2025-08-13T08-35-41Z).
Each download must match the pinned SHA-256 for its architecture.
Use it only for isolated local tests; select a supported S3 provider for production.
