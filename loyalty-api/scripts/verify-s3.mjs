// Round-trip check against the local Garage S3 API. Run from loyalty-api:
//   node scripts/verify-s3.mjs
// with GARAGE_S3_ENDPOINT, GARAGE_S3_REGION, GARAGE_KEY_ID and
// GARAGE_KEY_SECRET set (the dev values live in .env).
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';

const endpoint = process.env.GARAGE_S3_ENDPOINT ?? 'http://localhost:3900';
const region = process.env.GARAGE_S3_REGION ?? 'garage';
const keyId = process.env.GARAGE_KEY_ID;
const secret = process.env.GARAGE_KEY_SECRET;

if (!keyId || !secret) {
  console.error('set GARAGE_KEY_ID and GARAGE_KEY_SECRET (see .env.example)');
  process.exit(1);
}

const s3 = new S3Client({
  endpoint,
  region,
  credentials: { accessKeyId: keyId, secretAccessKey: secret },
  forcePathStyle: true,
});

const key = `verify-s3/${Date.now()}.txt`;
const body = 'loyalty-local round trip';

await s3.send(new PutObjectCommand({ Bucket: 'loyalty-local', Key: key, Body: body }));
const got = await s3.send(new GetObjectCommand({ Bucket: 'loyalty-local', Key: key }));
const text = await got.Body.transformToString('utf-8');
await s3.send(new DeleteObjectCommand({ Bucket: 'loyalty-local', Key: key }));

if (text !== body) {
  console.error(`round trip mismatch: got ${JSON.stringify(text)}`);
  process.exit(1);
}
console.log(`s3 round trip ok: put/get/delete ${key}`);
