import { mkdir, copyFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules/@vladmandic/face-api');
const destination = resolve(root, 'public/models');
// Vite copies public/ into the site even when Git ignores the file.
async function checkPublicFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (
      entry.isSymbolicLink() ||
      /(^|[.])env([.]|$)|^([.]git|[.]npmrc|[.]pgpass|[.]envrc|id_rsa|id_ed25519)$|[.](pem|key|p12|pfx|jks|keystore|dump|log)$|secret|credential|service[-_]?account|firebase-adminsdk/i.test(
        entry.name,
      )
    ) {
      throw new Error('Remove private files and links from public/ before starting the frontend.');
    }
    if (entry.isDirectory()) await checkPublicFiles(resolve(directory, entry.name));
  }
}
await checkPublicFiles(resolve(root, 'public'));
await mkdir(destination, { recursive: true });
for (const model of [
  'tiny_face_detector_model',
  'face_landmark_68_tiny_model',
  'face_recognition_model',
]) {
  for (const suffix of ['.bin', '-weights_manifest.json']) {
    await copyFile(resolve(source, 'model', model + suffix), resolve(destination, model + suffix));
  }
}
await copyFile(resolve(source, 'LICENSE'), resolve(destination, 'LICENSE.face-api.txt'));
console.log('Browser face models ready in public/models (no remote inference).');
