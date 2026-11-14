# Local build of the mc client image for the one-shot bucket job. See
# minio-server.Dockerfile for why this exists instead of pulling
# minio/mc:latest.
FROM alpine:3.21

RUN apk add --no-cache curl ca-certificates

ARG MC_RELEASE=RELEASE.2025-08-13T08-35-41Z
RUN curl -fsSL -o /usr/bin/mc \
      "https://github.com/minio/mc/releases/download/${MC_RELEASE}/mc.linux-amd64.${MC_RELEASE}" \
  && chmod +x /usr/bin/mc
