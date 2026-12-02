# Security Specification — JLK Services Multi-POS Supervision

## 1. Data Invariants
1. **Master Source of Truth**: `/entreprises/JLK/pointsDeVente/{posId}` is the isolation anchor. No cross-POS reads or writes are allowed for `GERANT`.
2. **CEO Exclusivity**: Only the bootstrapped CEO (`berthyl.mazambi@caratgroupe.cd`, verified email) or a verified `CEO` profile in `/users/{uid}` can create/modify POS documents, catalogue articles, prices, or correction logs, and can read `clotures/{dateKey}` or past revenue logs.
3. **Immutable Gérant Records**: A `GERANT` can create `ventes`, `ventesServices`, `depenses`, `entreesStock`, and `factures` strictly inside their assigned `posId`, with `createdBy == request.auth.uid` and `createdAt == request.time`. A `GERANT` can NEVER `update` or `delete` `ventes`, `ventesServices`, `depenses`, `entreesStock`, `factures`, or `logs_corrections`.
4. **Catalogue & POS Tariff Exclusivity**: A `GERANT` can NEVER create, update, or delete `/entreprises/JLK/catalogue/{articleId}`, `/entreprises/JLK/pointsDeVente/{posId}/servicesTarifaires/{serviceId}`, nor add/delete `articles` or `consommables` configuration. During a validated atomic sale transaction, a `GERANT` may ONLY update `variants` + `stockTotalRestant` + `updatedAt` on `articles`, or `quantiteStockRestante` + `updatedAt` on `consommables`.
5. **PII & Credential Isolation**: Password hashes and salts reside in `/entreprises/{entrepriseId}/pointsDeVente/{posId}/private/{credId}` and are readable/writable ONLY by the CEO.
6. **Temporal Integrity**: All `createdAt` / `updatedAt` timestamps on write must equal `request.time`.
7. **ID Poisoning & Payload Limits**: All path IDs (`entrepriseId`, `posId`, `articleId`, `serviceId`, `consommableId`, `venteId`, etc.) must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars). Every string validates `.size()` and arrays are bounded (`variants <= 50`, `consommablesUtilises <= 20`, `historique <= 100`).
8. **Global Exchange Rate Exclusivity**: `/entreprises/JLK/config/tauxChange` is readable by verified CEO & POS Gérant accounts, and writable strictly by the CEO with `tauxFCpour1USD > 0`.
9. **Bi-Devise Sales Integrity**: Every bi-devise sale payload validates `deviseSaisie in ['FC', 'USD']`, `montantSaisi > 0`, `tauxUtilise > 0`, `montantEquivFC > 0`, and `montantEquivUSD > 0`.
10. **Unified Multi-Activity POS & Team Attendance**: Every POS supports `JLK-MULTI` / `MULTI` (alongside legacy activity labels). `agents` are writable strictly by the CEO. `pointages` validate WGS84 coordinates (`lat` in `[-90, 90]`, `lng` in `[-180, 180]`), `statut in ['À l\'heure', 'Retard (> 08:00)']`, and `createdAt == request.time`. Public QR check-in runs through verified HMAC-SHA256 server endpoints without opening Firestore to unauthenticated writes.
11. **V6.2 Unified Business Logic Invariants**: Salon grille services are priced freely after service (`prixStandard == 0`), Habillement SKUs enforce fixed CEO prices on the server with automatic `monnaieRendueFC`/`monnaieRendueUSD`, and Salon consumables (`estPourVente == false`, `prixVente == 0`) are strictly internal charges (never sold at retail).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-POS Vente Read**: Gérant of `JLK-SALON-LEMBA-001` tries to `get` or `list` `/entreprises/JLK/pointsDeVente/JLK-HAB-MATETE-001/ventes`.
2. **Cross-POS Vente Write**: Gérant of `JLK-SALON-LEMBA-001` tries to `create` a sale inside `JLK-HAB-MATETE-001/ventes` or `ventesServices`.
3. **Gérant Deleting Sale**: Gérant tries to `delete` an existing sale (`ventes` or `ventesServices`) in their own POS.
4. **Gérant Modifying Sale Amount**: Gérant tries to `update` `montantTotal` or `montantPaye` on a sale in their own POS.
5. **Gérant Adding Catalogue or Tariff Item**: Gérant tries to `create` `/entreprises/JLK/catalogue/hack-item` or `/entreprises/JLK/pointsDeVente/{posId}/servicesTarifaires/hack-svc`.
6. **Gérant Changing Catalogue or Article Price**: Gérant tries to `update` `prixVente` on `/entreprises/JLK/catalogue/coupe-homme` or `nomArticleLibre` on `/entreprises/JLK/pointsDeVente/{posId}/articles/{id}`.
7. **Self-Role Escalation**: Any user tries to `create` or `update` `/users/{uid}` with `role: "CEO"`.
8. **Shadow Field Injection**: User injects `isVerified: true` or `adminOverride: true` into a `Vente` or `VenteService` create payload.
9. **Spoofed Unverified CEO Email**: Auth token with `email: "berthyl.mazambi@caratgroupe.cd"` and `email_verified: false`.
10. **Credential Hash Exfiltration**: Gérant tries to `get` `/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/private/credentials`.
11. **Cloture History Access by Gérant**: Gérant tries to `list` or `get` `/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/clotures`.
12. **Client Timestamp Tampering / ID Poisoning**: User submits `createdAt` in the past or an ID exceeding 128 characters.
13. **Gérant Adding Salon Tariff Service**: Gérant tries to `create` `/entreprises/JLK/pointsDeVente/JLK-SALON-LEMBA-001/servicesTarifaires/svc-evil`.
14. **Cross-POS Article Variant List**: Gérant of Lemba tries to `list` `/entreprises/JLK/pointsDeVente/JLK-HAB-MATETE-001/articles`.
15. **Gérant Modifying Global Exchange Rate**: Gérant tries to `create` or `update` `/entreprises/JLK/config/tauxChange`.
16. **Invalid Bi-Devise Sale Payload**: Gérant tries to `create` a sale with `deviseSaisie: "EUR"` or `montantSaisi: -10`.
17. **Unauthenticated Pointage / Agent Tampering**: Unauthenticated client tries to write directly to `/entreprises/JLK/pointsDeVente/{posId}/pointages/{id}` or `/notificationsWhatsApp/{id}`.
18. **Invalid GPS Coordinates in Pointage**: Write attempt with `lat: 120` or `lng: -240` fails Firestore rules bounds check.

