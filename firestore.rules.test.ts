import { 
  initializeTestEnvironment, 
  RulesTestEnvironment, 
  assertFails, 
  assertSucceeds 
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

describe('Firestore Security Rules', () => {
  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'ceasa-market-test',
      firestore: {
        rules: readFileSync('firestore.rules', 'utf8'),
        host: 'localhost',
        port: 8080,
      },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  // Helper to get firestore for a specific user
  const getDb = (auth?: { uid: string, email: string, email_verified?: boolean }) => {
    return testEnv.authenticatedContext(auth?.uid || 'anonymous', {
      email: auth?.email,
      email_verified: auth?.email_verified ?? false
    }).firestore();
  };

  it('P1: Identitiy Spoofing - should deny creating user with different UID', async () => {
    const db = getDb({ uid: 'attacker', email: 'attacker@ceasamarket.com' });
    const userDoc = doc(db, 'users/victim');
    await assertFails(setDoc(userDoc, { name: 'Attacker', role: 'seller', whatsapp: '11999999999' }));
  });

  it('P2: Role Escalation - should deny setting role to admin', async () => {
    const db = getDb({ uid: 'me', email: 'me@ceasamarket.com' });
    const userDoc = doc(db, 'users/me');
    await assertFails(setDoc(userDoc, { name: 'Me', role: 'admin', whatsapp: '11999999999' }));
  });

  it('P3: Stall Hijacking - should deny updating someone else\'s stall ownerId', async () => {
    const adminDb = testEnv.unauthenticatedContext().firestore(); // Just to setup
    // Setup a stall first
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'stalls/victim_stall'), {
        name: 'Victim Stall',
        ownerId: 'victim',
        location: 'Pav B',
        rating: 5,
        isActive: true
      });
    });

    const attackerDb = getDb({ uid: 'attacker', email: 'attacker@ceasamarket.com' });
    await assertFails(updateDoc(doc(attackerDb, 'stalls/victim_stall'), { ownerId: 'attacker' }));
  });

  it('P5: Product Ownership Bypass - should deny adding product to someone else\'s stall', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'stalls/victim_stall'), {
        name: 'Victim Stall',
        ownerId: 'victim',
        location: 'Pav B',
        rating: 5,
        isActive: true
      });
    });

    const attackerDb = getDb({ uid: 'attacker', email: 'attacker@ceasamarket.com' });
    await assertFails(setDoc(doc(attackerDb, 'stallProducts/new_prod'), {
      stallId: 'victim_stall',
      productId: 'p1',
      price: 10,
      stock: 5
    }));
  });

  it('Succes Path: Seller can add product to their own stall', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'stalls/my_stall'), {
        name: 'My Stall',
        ownerId: 'me',
        location: 'Pav B',
        rating: 5,
        isActive: true
      });
    });

    const meDb = getDb({ uid: 'me', email: 'me@ceasamarket.com' });
    await assertSucceeds(setDoc(doc(meDb, 'stallProducts/new_prod'), {
      stallId: 'my_stall',
      productId: 'p1',
      price: 10,
      stock: 5
    }));
  });
});
