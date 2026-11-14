# Local build of the MinIO server image. This exists because Docker Hub
# serves 401 for the minio/* repositories from some networks (verified with
# a valid bearer token against registry-1.docker.io), and the dl.min.io
# aistor binary is the licensed AIStor build, which refuses to create
# buckets without a license. The community server binary is therefore
# extracted from the frozen bitnamilegacy/minio image (community build
# DEVELOPMENT.2025-05-24T17-08-30Z) and wrapped with the official
# entrypoint semantics. The mc client comes from the pinned community
# GitHub release. Delete this file and the build block in
# docker-compose.yml once the registry serves minio/minio again.
FROM bitnamilegacy/minio:latest AS source

FROM alpine:3.21

RUN apk add --no-cache curl ca-certificates

# Community server binary, extracted from the source image.
COPY --from=source /opt/bitnami/minio/bin/minio /usr/bin/minio
RUN chmod +x /usr/bin/minio

# mc client, pinned community release, so the one-shot init job uses the
# same build.
ARG MC_RELEASE=RELEASE.2025-08-13T08-35-41Z
RUN curl -fsSL -o /usr/bin/mc \
      "https://github.com/minio/mc/releases/download/${MC_RELEASE}/mc.linux-amd64.${MC_RELEASE}" \
  && chmod +x /usr/bin/mc

EXPOSE 9000 9001

ENTRYPOINT ["/usr/bin/minio"]
