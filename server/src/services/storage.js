// Uploaded files (evidence, course files, QAR reports …).
//
// Where they are kept:
//   - Cloudflare R2, when R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET are set
//     (the file goes to "<bucket name>/<id>", e.g. "evidence/66f0…").
//   - Otherwise inside MongoDB using GridFS, as before (handy on your own computer).
//
// Either way the routes get back a MongoDB ObjectId, so nothing else in the app changes.
// Files saved in GridFS before the switch to R2 can still be opened: openFile() looks in R2 first,
// and if the file is not there it looks in GridFS.
import mongoose from 'mongoose';
import { PassThrough, Readable } from 'node:stream';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

const R2 = {
  accountId: process.env.R2_ACCOUNT_ID || '',
  accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  bucket: process.env.R2_BUCKET || ''
};
const useR2 = Boolean(R2.accountId && R2.accessKeyId && R2.secretAccessKey && R2.bucket);

const r2 = useR2
  ? new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT || `https://${R2.accountId}.r2.cloudflarestorage.com`,   // R2_ENDPOINT: only for testing
      credentials: { accessKeyId: R2.accessKeyId, secretAccessKey: R2.secretAccessKey }
    })
  : null;

/** Where new files are saved now: 'r2' or 'mongodb'. */
export const storageMode = () => (useR2 ? 'r2' : 'mongodb');

// Buckets: "evidence" (NBA evidence) and "coursefiles" (OBE course documents).
function gridBucket(bucketName = 'evidence') {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName });
}

const r2Key = (bucketName, id) => `${bucketName}/${String(id)}`;

// R2 only accepts plain text in its "metadata" labels, so values are turned into short strings.
function r2Meta(filename, metadata = {}) {
  const out = { filename: encodeURIComponent(filename || 'file').slice(0, 500) };
  for (const [k, v] of Object.entries(metadata || {})) {
    if (v === undefined || v === null) continue;
    out[k.toLowerCase().replace(/[^a-z0-9-]/g, '-')] = encodeURIComponent(String(v)).slice(0, 500);
  }
  return out;
}

export async function saveFile({ buffer, filename, contentType, metadata, bucketName = 'evidence' }) {
  if (useR2) {
    const id = new mongoose.Types.ObjectId();
    await r2.send(new PutObjectCommand({
      Bucket: R2.bucket,
      Key: r2Key(bucketName, id),
      Body: buffer,
      ContentType: contentType || 'application/octet-stream',
      Metadata: r2Meta(filename, metadata)
    }));
    return id;
  }
  return new Promise((resolve, reject) => {
    const upload = gridBucket(bucketName).openUploadStream(filename, { contentType, metadata });
    Readable.from(buffer).pipe(upload).on('error', reject).on('finish', () => resolve(upload.id));
  });
}

/** Returns a stream of the file at once (the routes pipe it to the browser). Errors arrive as 'error' events. */
export function openFile(id, bucketName = 'evidence') {
  const fromGrid = () => gridBucket(bucketName).openDownloadStream(new mongoose.Types.ObjectId(String(id)));
  if (!useR2) return fromGrid();

  const out = new PassThrough();
  const forward = (src) => {
    src.on('error', (e) => out.destroy(e));
    src.pipe(out);
  };
  r2.send(new GetObjectCommand({ Bucket: R2.bucket, Key: r2Key(bucketName, id) }))
    .then((res) => forward(res.Body))
    .catch((e) => {
      const missing = e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404;
      if (!missing) { out.destroy(e); return; }
      try { forward(fromGrid()); }          // an older file, saved in MongoDB before the move to R2
      catch (err) { out.destroy(err); }
    });
  return out;
}
