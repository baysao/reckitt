# One-shot bootstrap image for the Garage init job. It drives the admin API
# with curl and jq, so it needs no garage binary and no metadata access.
FROM alpine:3.21

RUN apk add --no-cache curl jq

COPY garage-init.sh /garage-init.sh
