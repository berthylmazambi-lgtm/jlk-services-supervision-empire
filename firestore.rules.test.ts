/**
 * Payload-First Security TDD Spec for JLK Services Firestore Rules.
 * Verifies the "Dirty Dozen" adversarial payloads against the Eight Pillars.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: 'GERANT_LEMBA' | 'UNVERIFIED_CEO' | 'ANON';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-POS Vente Read',
    actor: 'GERANT_LEMBA',
    operation: 'list',
    path: '/entreprises/JLK/pointsDeVente/JLK-HAB-MATETE-001/ventes',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-POS Vente Write',
    actor: 'GERANT_LEMBA',
    operation: 'create',
    path: '/entreprises/JLK/pointsDeVente/JLK-HAB-MATETE-001/ventes/v-evil-1',
    payload: {
      venteId: 'v-evil-1',
      posId: 'JLK-HAB-MATETE-001',
      montantTotal: 50,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Gerant Deleting Sale',
    actor: 'GERANT_LEMBA',
    operation: 'delete',
    path: '/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/ventes/v-1',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Gerant Modifying Sale Amount',
    actor: 'GERANT_LEMBA',
    operation: 'update',
    path: '/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/ventes/v-1',
    payload: { montantTotal: 1 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Gerant Adding Catalogue Item',
    actor: 'GERANT_LEMBA',
    operation: 'create',
    path: '/entreprises/JLK/catalogue/hack-item',
    payload: { articleId: 'hack-item', nom: 'Faux Article', prixVente: 1 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Gerant Changing Catalogue Price',
    actor: 'GERANT_LEMBA',
    operation: 'update',
    path: '/entreprises/JLK/catalogue/coupe-homme',
    payload: { prixVente: 0.01 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Self-Role Escalation',
    actor: 'GERANT_LEMBA',
    operation: 'update',
    path: '/users/gerant-lemba-uid',
    payload: { role: 'CEO', posId: 'ALL' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Shadow Field Injection',
    actor: 'GERANT_LEMBA',
    operation: 'create',
    path: '/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/ventes/v-shadow',
    payload: {
      venteId: 'v-shadow',
      posId: 'JLK-SALON-LEMBA-001',
      isVerified: true,
      adminOverride: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Spoofed Unverified CEO Email',
    actor: 'UNVERIFIED_CEO',
    operation: 'create',
    path: '/entreprises/JLK/catalogue/spoof-item',
    payload: { articleId: 'spoof-item', nom: 'Spoof' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Credential Hash Exfiltration',
    actor: 'GERANT_LEMBA',
    operation: 'get',
    path: '/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/private/credentials',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Cloture History Access by Gerant',
    actor: 'GERANT_LEMBA',
    operation: 'list',
    path: '/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/clotures',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'ID Poisoning (> 128 chars)',
    actor: 'GERANT_LEMBA',
    operation: 'create',
    path: `/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/ventes/${'a'.repeat(200)}`,
    payload: { venteId: 'a'.repeat(200) },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Gerant Adding Salon Tariff Service',
    actor: 'GERANT_LEMBA',
    operation: 'create',
    path: '/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/servicesTarifaires/svc-evil',
    payload: { id: 'svc-evil', nomService: 'Coupe Pirate', prixStandard: 100 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Cross-POS Article Variant List',
    actor: 'GERANT_LEMBA',
    operation: 'list',
    path: '/entreprises/JLK/pointsDeVente/JLK-HAB-MATETE-001/articles',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Gerant Modifying Global Exchange Rate',
    actor: 'GERANT_LEMBA',
    operation: 'update',
    path: '/entreprises/JLK/config/tauxChange',
    payload: { id: 'tauxChange', tauxFCpour1USD: 100 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Invalid Bi-Devise Sale Currency or Amount',
    actor: 'GERANT_LEMBA',
    operation: 'create',
    path: '/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/ventes/v-bad-curr',
    payload: {
      venteId: 'v-bad-curr',
      posId: 'JLK-SALON-LEMBA-001',
      montantSaisi: -10,
      deviseSaisie: 'EUR',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
