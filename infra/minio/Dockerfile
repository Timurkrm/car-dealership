# Isolated Compose environments only. Both targets use the upstream Linux releases.
FROM alpine:3.22 AS base
RUN apk add --no-cache ca-certificates curl
ARG TARGETARCH

FROM base AS server
RUN set -eu; \
    case "$TARGETARCH" in \
      amd64) sha=7c5bd8512c6e966455b1d198209358b2d191c77a83ab377c4073281065fb855f ;; \
      arm64) sha=5c83cd2cf151717ba0243f73e1c7802ff36e272b67144bdd7f1f7d684fd6f03d ;; \
      *) echo "Unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    release=RELEASE.2025-09-07T16-13-09Z; \
    curl --fail --silent --show-error --location --retry 3 --max-time 180 \
      "https://github.com/minio/minio/releases/download/$release/minio.linux-$TARGETARCH.$release" -o /usr/local/bin/minio; \
    echo "$sha  /usr/local/bin/minio" | sha256sum -c -; \
    chmod 0755 /usr/local/bin/minio; \
    minio --version
ENTRYPOINT ["minio"]

FROM base AS client
RUN set -eu; \
    case "$TARGETARCH" in \
      amd64) sha=01f866e9c5f9b87c2b09116fa5d7c06695b106242d829a8bb32990c00312e891 ;; \
      arm64) sha=14c8c9616cfce4636add161304353244e8de383b2e2752c0e9dad01d4c27c12c ;; \
      *) echo "Unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    release=RELEASE.2025-08-13T08-35-41Z; \
    curl --fail --silent --show-error --location --retry 3 --max-time 180 \
      "https://github.com/minio/mc/releases/download/$release/mc.linux-$TARGETARCH.$release" -o /usr/local/bin/mc; \
    echo "$sha  /usr/local/bin/mc" | sha256sum -c -; \
    chmod 0755 /usr/local/bin/mc; \
    mc --version
ENTRYPOINT ["mc"]
