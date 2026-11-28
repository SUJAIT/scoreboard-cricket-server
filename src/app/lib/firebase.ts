import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import config from '../config';

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: config.firebase.project_id,
      clientEmail: config.firebase.client_email,
      privateKey: config.firebase.private_key,
    }),
  });
}

export const firebaseAuth = getAuth();
