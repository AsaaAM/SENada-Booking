import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const keyPath = process.env.SERVICE_ACCOUNT_PATH || './serviceAccountKey.json';
const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

export function firestoreReady() {
  return emulator || Boolean(keyPath && fs.existsSync(path.resolve(keyPath)));
}

function siapkanApp() {
  if (getApps().length === 0) {
    initializeApp(emulator ? { projectId: 'demo-senada' } : { credential: cert(path.resolve(keyPath)) });
  }
}

export function getDb() {
  siapkanApp();
  return getFirestore();
}

export function auth() {
  siapkanApp();
  return getAuth();
}
