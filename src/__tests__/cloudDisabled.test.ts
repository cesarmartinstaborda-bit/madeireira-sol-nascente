import { expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ init: vi.fn(), getFirestore: vi.fn(), getAuth: vi.fn() }));
vi.mock('firebase/app', () => ({ initializeApp: sdk.init, getApps: () => [], getApp: vi.fn() }));
vi.mock('firebase/firestore', () => ({ getFirestore: sdk.getFirestore }));
vi.mock('firebase/auth', () => ({ getAuth: sdk.getAuth }));

import cloudConfig from '../../cloud.config.json';
import firebaseConfig from '../../firebase-applet-config.json';
import { getFirestoreDb, isFirebaseConfigured } from '../utils/firebaseSync';
import { getAccessToken, getFirebaseAuth, googleSignIn } from '../utils/googleAuth';

it('configuração padrão desta cópia não inicializa Firebase, Firestore nem login Google', async () => {
  expect(cloudConfig.cloudEnabled).toBe(false);
  expect(firebaseConfig.projectId).toBe('demo-madeireira-dev');
  expect(isFirebaseConfigured()).toBe(false);
  expect(getFirestoreDb()).toBeNull();
  expect(getFirebaseAuth()).toBeNull();
  await expect(googleSignIn()).rejects.toThrow('não disponível');
  expect(await getAccessToken()).toBeNull();
  expect(sdk.init).not.toHaveBeenCalled();
  expect(sdk.getFirestore).not.toHaveBeenCalled();
  expect(sdk.getAuth).not.toHaveBeenCalled();
});
