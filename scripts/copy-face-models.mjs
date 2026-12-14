import { mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules/@vladmandic/face-api');
const destination = resolve(root, 'public/models');
await mkdir(destination, { recursive: true });
for (const model of ['tiny_face_detector_model', 'face_landmark_68_tiny_model', 'face_recognition_model']) {
  for (const suffix of ['.bin', '-weights_manifest.json']) {
    await copyFile(resolve(source, 'model', model + suffix), resolve(destination, model + suffix));
  }
}
await copyFile(resolve(source, 'LICENSE'), resolve(destination, 'LICENSE.face-api.txt'));
console.log('Browser face models ready in public/models (no remote inference).');
