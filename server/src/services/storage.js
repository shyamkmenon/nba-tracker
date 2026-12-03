// Evidence files are kept inside MongoDB using GridFS (bucket "evidence").
// Later this can be swapped for S3-compatible storage without changing the routes.
import mongoose from 'mongoose';
import { Readable } from 'node:stream';

// Buckets: "evidence" (NBA evidence) and "coursefiles" (OBE course documents).
function bucket(bucketName = 'evidence') {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName });
}

export function saveFile({ buffer, filename, contentType, metadata, bucketName = 'evidence' }) {
  return new Promise((resolve, reject) => {
    const upload = bucket(bucketName).openUploadStream(filename, { contentType, metadata });
    Readable.from(buffer).pipe(upload).on('error', reject).on('finish', () => resolve(upload.id));
  });
}

export function openFile(id, bucketName = 'evidence') {
  return bucket(bucketName).openDownloadStream(new mongoose.Types.ObjectId(String(id)));
}
