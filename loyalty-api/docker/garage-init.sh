#!/bin/sh
# One-shot Garage bootstrap over the admin API: stage and apply the
# single-node layout, create the loyalty-local bucket with its global
# alias, import the dev access key (GK + 24 hex chars id, 64 hex chars
# secret) and grant it the bucket. Idempotent: every step checks before it
# acts, so repeated compose up converges instead of failing. The fixed dev
# values are documented in docker/garage.toml.
set -e

ADMIN="http://garage:3901"
AUTH="Authorization: Bearer local-dev-admin-token"
CT="Content-Type: application/json"
# 10 GiB: the smallest capacity the v1.1 layout engine accepts for the
# 256-partition ring with replication_factor 1.
CAPACITY=10737418240
BUCKET_ALIAS="loyalty-local"

until curl -fsS -H "$AUTH" "$ADMIN/v1/status" > /dev/null 2>&1; do
  sleep 1
done

NODE_ID=$(curl -fsS -H "$AUTH" "$ADMIN/v1/status" | jq -r '.node')
LAYOUT=$(curl -fsS -H "$AUTH" "$ADMIN/v1/layout")
VERSION=$(echo "$LAYOUT" | jq -r '.version')
ROLE_PRESENT=$(echo "$LAYOUT" | jq -r --arg id "$NODE_ID" '[.roles[] | select(.id == $id)] | length')

echo "node: $NODE_ID"

if [ "$ROLE_PRESENT" -gt 0 ]; then
  echo "layout: role already applied at version $VERSION"
else
  # The role update is an ARRAY of {id, zone, capacity, tags}.
  curl -fsS -X POST -H "$AUTH" -H "$CT" \
    -d "[{\"id\": \"$NODE_ID\", \"zone\": \"dc1\", \"capacity\": $CAPACITY, \"tags\": []}]" \
    "$ADMIN/v1/layout" > /dev/null
  curl -fsS -X POST -H "$AUTH" -H "$CT" \
    -d "{\"version\": $((VERSION + 1))}" \
    "$ADMIN/v1/layout/apply" > /dev/null
  echo "layout: role applied at version $((VERSION + 1))"
fi

BUCKET_PRESENT=$(curl -fsS -H "$AUTH" "$ADMIN/v1/bucket" | jq -r --arg a "$BUCKET_ALIAS" '[.[] | select(.globalAliases | index($a))] | length')
if [ "$BUCKET_PRESENT" -gt 0 ]; then
  echo "bucket: $BUCKET_ALIAS already exists"
else
  BUCKET_ID=$(curl -fsS -X POST -H "$AUTH" -H "$CT" -d "{\"name\": \"$BUCKET_ALIAS\"}" "$ADMIN/v1/bucket" | jq -r '.id')
  curl -fsS -X PUT -H "$AUTH" "$ADMIN/v1/bucket/alias/global?id=$BUCKET_ID&alias=$BUCKET_ALIAS" > /dev/null
  echo "bucket: $BUCKET_ALIAS created (id $BUCKET_ID)"
fi

KEY_PRESENT=$(curl -fsS -H "$AUTH" "$ADMIN/v1/key" | jq -r --arg id "$GARAGE_KEY_ID" '[.[] | select(.accessKeyId == $id)] | length')
if [ "$KEY_PRESENT" -gt 0 ]; then
  echo "key: app key already imported"
else
  curl -fsS -X POST -H "$AUTH" -H "$CT" \
    -d "{\"name\": \"app-key\", \"accessKeyId\": \"$GARAGE_KEY_ID\", \"secretAccessKey\": \"$GARAGE_KEY_SECRET\"}" \
    "$ADMIN/v1/key/import" > /dev/null
  echo "key: imported as $GARAGE_KEY_ID"
fi

BUCKET_ID=$(curl -fsS -H "$AUTH" "$ADMIN/v1/bucket" | jq -r --arg a "$BUCKET_ALIAS" '.[] | select(.globalAliases | index($a)) | .id')
curl -fsS -X POST -H "$AUTH" -H "$CT" \
  -d "{\"bucketId\": \"$BUCKET_ID\", \"accessKeyId\": \"$GARAGE_KEY_ID\", \"permissions\": {\"read\": true, \"write\": true, \"owner\": true}}" \
  "$ADMIN/v1/bucket/allow" > /dev/null
echo "grant: app key owns $BUCKET_ALIAS"
