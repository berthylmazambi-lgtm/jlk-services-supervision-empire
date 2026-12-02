import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe,
} from 'firebase/firestore';
import {auth, db, handleFirestoreError, OperationType} from '../firebase';
import {
  AgentPOS,
  AlerteFraudeRecord,
  ArticleLibrePOS,
  CatalogueArticle,
  Consommable,
  Facture,
  Invitation,
  JLK_BRAND,
  LogCorrection,
  PointDeVente,
  PointageRecord,
  RapportFiscalRecord,
  ServiceTarifaire,
  TauxChangeConfig,
  UserSession,
  Vente,
  VenteService,
  WhatsAppNotificationRecord,
} from '../types/jlk';

const ENTREPRISE_ID = JLK_BRAND.entrepriseId;

export async function ensureEntrepriseAndCeoProfile(session: UserSession): Promise<void> {
  if (
    session.authMode !== 'firebase-google' ||
    !auth.currentUser ||
    !auth.currentUser.emailVerified
  ) {
    return;
  }
  const uid = auth.currentUser.uid;
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        email: session.email,
        role: session.role,
        posId: session.posId,
        typeActivite: session.typeActivite,
        displayName: session.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  if (session.role === 'CEO') {
    const entPath = `entreprises/${ENTREPRISE_ID}`;
    try {
      const entRef = doc(db, 'entreprises', ENTREPRISE_ID);
      const snap = await getDoc(entRef);
      if (!snap.exists()) {
        await setDoc(entRef, {
          nom: JLK_BRAND.companyName,
          ceoEmail: JLK_BRAND.ceoEmail,
          telephones: [...JLK_BRAND.phones],
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, entPath);
    }
  }
}

export async function syncTauxChangeToFirestore(config: TauxChangeConfig): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/config/tauxChange`;
  try {
    const ref = doc(db, 'entreprises', ENTREPRISE_ID, 'config', 'tauxChange');
    await setDoc(ref, {
      id: 'tauxChange',
      tauxFCpour1USD: config.tauxFCpour1USD,
      dateDerniereModification: config.dateDerniereModification,
      modifiePar: config.modifiePar,
      historique: config.historique,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncPosToFirestore(pos: PointDeVente): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${pos.posId}`;
  try {
    const ref = doc(db, 'entreprises', ENTREPRISE_ID, 'pointsDeVente', pos.posId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        posId: pos.posId,
        nom: pos.nom,
        typeActivite: pos.typeActivite,
        type: pos.type || 'MULTI',
        adresse: pos.adresse,
        reference: pos.reference,
        telephone: pos.telephone,
        photoUrl: pos.photoUrl || '',
        ...(typeof pos.lat === 'number' ? {lat: pos.lat} : {}),
        ...(typeof pos.lng === 'number' ? {lng: pos.lng} : {}),
        ...(typeof pos.gpsAccuracy === 'number' ? {gpsAccuracy: pos.gpsAccuracy} : {}),
        ...(pos.googleMapsUrl ? {googleMapsUrl: pos.googleMapsUrl} : {}),
        gerantUsername: pos.gerantUsername,
        gerantEmail: pos.gerantEmail || '',
        actif: pos.actif,
        catalogueConfigured: Boolean(pos.catalogueConfigured),
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        nom: pos.nom,
        adresse: pos.adresse,
        telephone: pos.telephone,
        photoUrl: pos.photoUrl || '',
        ...(typeof pos.lat === 'number' ? {lat: pos.lat} : {}),
        ...(typeof pos.lng === 'number' ? {lng: pos.lng} : {}),
        ...(typeof pos.gpsAccuracy === 'number' ? {gpsAccuracy: pos.gpsAccuracy} : {}),
        ...(pos.googleMapsUrl ? {googleMapsUrl: pos.googleMapsUrl} : {}),
        gerantUsername: pos.gerantUsername,
        gerantEmail: pos.gerantEmail || '',
        actif: pos.actif,
        catalogueConfigured: Boolean(pos.catalogueConfigured),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCatalogueToFirestore(article: CatalogueArticle): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/catalogue/${article.articleId}`;
  try {
    const ref = doc(db, 'entreprises', ENTREPRISE_ID, 'catalogue', article.articleId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        articleId: article.articleId,
        nom: article.nom,
        categorie: article.categorie,
        typeActivite: article.typeActivite,
        prixVente: article.prixVente,
        seuilAlerte: article.seuilAlerte,
        unite: article.unite,
        isService: article.isService,
        actif: article.actif,
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        nom: article.nom,
        categorie: article.categorie,
        typeActivite: article.typeActivite,
        prixVente: article.prixVente,
        seuilAlerte: article.seuilAlerte,
        unite: article.unite,
        isService: article.isService,
        actif: article.actif,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncArticleLibreToFirestore(article: ArticleLibrePOS): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${article.posId}/articles/${article.id}`;
  try {
    const ref = doc(db, 'entreprises', ENTREPRISE_ID, 'pointsDeVente', article.posId, 'articles', article.id);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: article.id,
        posId: article.posId,
        nomArticleLibre: article.nomArticleLibre,
        categorie: article.categorie,
        description: article.description || '',
        photoPrincipaleUrl: article.photoPrincipaleUrl || '',
        variants: article.variants,
        stockTotalInitial: article.stockTotalInitial,
        stockTotalRestant: article.stockTotalRestant,
        seuilAlerte: article.seuilAlerte,
        actif: article.actif,
        gerantEmail: article.gerantEmail || '',
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        nomArticleLibre: article.nomArticleLibre,
        categorie: article.categorie,
        description: article.description || '',
        photoPrincipaleUrl: article.photoPrincipaleUrl || '',
        variants: article.variants,
        stockTotalInitial: article.stockTotalInitial,
        stockTotalRestant: article.stockTotalRestant,
        seuilAlerte: article.seuilAlerte,
        actif: article.actif,
        gerantEmail: article.gerantEmail || '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncServiceTarifaireToFirestore(service: ServiceTarifaire): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${service.posId}/servicesTarifaires/${service.id}`;
  try {
    const ref = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      service.posId,
      'servicesTarifaires',
      service.id
    );
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: service.id,
        posId: service.posId,
        categorie: service.categorie,
        nomService: service.nomService,
        prixStandard: service.prixStandard,
        actif: service.actif,
        gerantEmail: service.gerantEmail || '',
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        categorie: service.categorie,
        nomService: service.nomService,
        prixStandard: service.prixStandard,
        actif: service.actif,
        gerantEmail: service.gerantEmail || '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncConsommableToFirestore(consommable: Consommable): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${consommable.posId}/consommables/${consommable.id}`;
  try {
    const ref = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      consommable.posId,
      'consommables',
      consommable.id
    );
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: consommable.id,
        posId: consommable.posId,
        nom: consommable.nom,
        ...(consommable.nomGenerique ? {nomGenerique: consommable.nomGenerique} : {}),
        ...(consommable.marque ? {marque: consommable.marque} : {}),
        ...(consommable.unite ? {unite: consommable.unite} : {}),
        ...(consommable.dateEntree ? {dateEntree: consommable.dateEntree} : {}),
        quantiteStockInitiale: consommable.quantiteStockInitiale,
        quantiteStockRestante: consommable.quantiteStockRestante,
        seuilAlerte: consommable.seuilAlerte,
        estPourVente: false,
        prixVente: 0,
        actif: consommable.actif,
        gerantEmail: consommable.gerantEmail || '',
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        nom: consommable.nom,
        ...(consommable.nomGenerique ? {nomGenerique: consommable.nomGenerique} : {}),
        ...(consommable.marque ? {marque: consommable.marque} : {}),
        ...(consommable.unite ? {unite: consommable.unite} : {}),
        ...(consommable.dateEntree ? {dateEntree: consommable.dateEntree} : {}),
        quantiteStockInitiale: consommable.quantiteStockInitiale,
        quantiteStockRestante: consommable.quantiteStockRestante,
        seuilAlerte: consommable.seuilAlerte,
        estPourVente: false,
        prixVente: 0,
        actif: consommable.actif,
        gerantEmail: consommable.gerantEmail || '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncChargeConsumptionToFirestore(
  posId: string,
  consoId: string,
  newRestant: number
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${posId}/consommables/${consoId}`;
  try {
    const ref = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      posId,
      'consommables',
      consoId
    );
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        quantiteStockRestante: Math.max(0, newRestant),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function runAtomicArticleSaleTransaction(
  vente: Vente,
  facture: Facture,
  updatedArticle: ArticleLibrePOS
): Promise<void> {
  if (!auth.currentUser) return;
  const articlePath = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${vente.posId}/articles/${vente.articleId}`;
  try {
    const articleRef = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      vente.posId,
      'articles',
      vente.articleId
    );
    const venteRef = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      vente.posId,
      'ventes',
      vente.venteId
    );
    const factureRef = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      vente.posId,
      'factures',
      facture.factureId
    );

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(articleRef);
      if (snap.exists()) {
        const data = snap.data() as {variants?: ArticleLibrePOS['variants']};
        const variants = Array.isArray(data.variants) ? [...data.variants] : [];
        const targetIdx = variants.findIndex((v) => v.sku === vente.variantSku);
        if (targetIdx >= 0) {
          if (variants[targetIdx].quantiteStockRestante < vente.quantite) {
            throw new Error('Stock insuffisant dans Firestore.');
          }
          variants[targetIdx] = {
            ...variants[targetIdx],
            quantiteStockRestante: variants[targetIdx].quantiteStockRestante - vente.quantite,
          };
          const newTotalRestant = variants.reduce((s, v) => s + v.quantiteStockRestante, 0);
          tx.update(articleRef, {
            variants,
            stockTotalRestant: newTotalRestant,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        tx.set(articleRef, {
          id: updatedArticle.id,
          posId: updatedArticle.posId,
          nomArticleLibre: updatedArticle.nomArticleLibre,
          categorie: updatedArticle.categorie,
          description: updatedArticle.description || '',
          photoPrincipaleUrl: updatedArticle.photoPrincipaleUrl || '',
          variants: updatedArticle.variants,
          stockTotalInitial: updatedArticle.stockTotalInitial,
          stockTotalRestant: updatedArticle.stockTotalRestant,
          seuilAlerte: updatedArticle.seuilAlerte,
          actif: updatedArticle.actif,
          gerantEmail: updatedArticle.gerantEmail || '',
          createdBy: auth.currentUser!.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(venteRef, {
        venteId: vente.venteId,
        posId: vente.posId,
        typeActivite: vente.typeActivite,
        articleId: vente.articleId,
        articleNom: vente.articleNom,
        variantSku: vente.variantSku || '',
        marque: vente.marque || '',
        taille: vente.taille || '',
        couleur: vente.couleur || '',
        quantite: vente.quantite,
        prixUnitaire: vente.prixUnitaire,
        montantTotal: vente.montantTotal,
        ...(vente.montantPaye !== undefined ? {montantPaye: vente.montantPaye} : {}),
        ...(vente.monnaieRendueFC !== undefined
          ? {monnaieRendueFC: vente.monnaieRendueFC}
          : {}),
        ...(vente.monnaieRendueUSD !== undefined
          ? {monnaieRendueUSD: vente.monnaieRendueUSD}
          : {}),
        ...(vente.montantSaisi !== undefined ? {montantSaisi: vente.montantSaisi} : {}),
        ...(vente.deviseSaisie !== undefined ? {deviseSaisie: vente.deviseSaisie} : {}),
        ...(vente.tauxUtilise !== undefined ? {tauxUtilise: vente.tauxUtilise} : {}),
        ...(vente.montantEquivFC !== undefined ? {montantEquivFC: vente.montantEquivFC} : {}),
        ...(vente.montantEquivUSD !== undefined ? {montantEquivUSD: vente.montantEquivUSD} : {}),
        factureNumero: vente.factureNumero,
        ...(vente.numeroFacture ? {numeroFacture: vente.numeroFacture} : {}),
        dateKey: vente.dateKey,
        ...(vente.dateString ? {dateString: vente.dateString} : {}),
        ...(vente.heureKinshasa ? {heureKinshasa: vente.heureKinshasa} : {}),
        ...(vente.dateAffichee ? {dateAffichee: vente.dateAffichee} : {}),
        ...(typeof vente.dateKinshasa === 'number' ? {dateKinshasa: vente.dateKinshasa} : {}),
        clientNom: vente.clientNom,
        statut: vente.statut,
        ...(vente.hash ? {hash: vente.hash} : {}),
        ...(vente.previousHash ? {previousHash: vente.previousHash} : {}),
        ...(typeof vente.chainIndex === 'number' ? {chainIndex: vente.chainIndex} : {}),
        ...(vente.source ? {source: vente.source} : {}),
        createdBy: auth.currentUser!.uid,
        auteurNom: vente.auteurNom,
        gerantEmail: vente.gerantEmail || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(factureRef, {
        factureId: facture.factureId,
        numero: facture.numero,
        ...(facture.numeroFacture ? {numeroFacture: facture.numeroFacture} : {}),
        posId: facture.posId,
        posNom: facture.posNom,
        typeActivite: facture.typeActivite,
        ...(facture.typeVente ? {typeVente: facture.typeVente} : {}),
        venteId: facture.venteId,
        articleNom: facture.articleNom,
        variantSku: facture.variantSku || '',
        marque: facture.marque || '',
        taille: facture.taille || '',
        couleur: facture.couleur || '',
        quantite: facture.quantite,
        prixUnitaire: facture.prixUnitaire,
        montantTotal: facture.montantTotal,
        ...(facture.montantPaye !== undefined ? {montantPaye: facture.montantPaye} : {}),
        ...(facture.monnaieRendueFC !== undefined
          ? {monnaieRendueFC: facture.monnaieRendueFC}
          : {}),
        ...(facture.monnaieRendueUSD !== undefined
          ? {monnaieRendueUSD: facture.monnaieRendueUSD}
          : {}),
        ...(facture.montantSaisi !== undefined ? {montantSaisi: facture.montantSaisi} : {}),
        ...(facture.deviseSaisie !== undefined ? {deviseSaisie: facture.deviseSaisie} : {}),
        ...(facture.tauxUtilise !== undefined ? {tauxUtilise: facture.tauxUtilise} : {}),
        ...(facture.montantEquivFC !== undefined ? {montantEquivFC: facture.montantEquivFC} : {}),
        ...(facture.montantEquivUSD !== undefined
          ? {montantEquivUSD: facture.montantEquivUSD}
          : {}),
        dateKey: facture.dateKey,
        ...(facture.dateString ? {dateString: facture.dateString} : {}),
        ...(facture.heureKinshasa ? {heureKinshasa: facture.heureKinshasa} : {}),
        ...(facture.dateAffichee ? {dateAffichee: facture.dateAffichee} : {}),
        ...(typeof facture.dateKinshasa === 'number' ? {dateKinshasa: facture.dateKinshasa} : {}),
        clientNom: facture.clientNom,
        ...(facture.hash ? {hash: facture.hash} : {}),
        ...(facture.previousHash ? {previousHash: facture.previousHash} : {}),
        ...(typeof facture.chainIndex === 'number' ? {chainIndex: facture.chainIndex} : {}),
        ...(facture.source ? {source: facture.source} : {}),
        createdBy: auth.currentUser!.uid,
        gerantEmail: facture.gerantEmail || '',
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, articlePath);
  }
}

export async function runAtomicSalonServiceTransaction(
  venteService: VenteService,
  facture: Facture,
  updatedConsommables: Consommable[]
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${venteService.posId}/ventesServices/${venteService.id}`;
  try {
    const vsRef = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      venteService.posId,
      'ventesServices',
      venteService.id
    );
    const factureRef = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      venteService.posId,
      'factures',
      facture.factureId
    );

    await runTransaction(db, async (tx) => {
      for (const used of venteService.consommablesUtilises) {
        const consRef = doc(
          db,
          'entreprises',
          ENTREPRISE_ID,
          'pointsDeVente',
          venteService.posId,
          'consommables',
          used.consommableId
        );
        const snap = await tx.get(consRef);
        if (snap.exists()) {
          const currentQty = Number((snap.data() as {quantiteStockRestante?: number}).quantiteStockRestante ?? 0);
          if (currentQty < used.quantite) {
            throw new Error(`Stock consommable insuffisant pour ${used.nom}.`);
          }
          tx.update(consRef, {
            quantiteStockRestante: currentQty - used.quantite,
            updatedAt: serverTimestamp(),
          });
        } else {
          const fallback = updatedConsommables.find((c) => c.id === used.consommableId);
          if (fallback) {
            tx.set(consRef, {
              id: fallback.id,
              posId: fallback.posId,
              nom: fallback.nom,
              ...(fallback.nomGenerique ? {nomGenerique: fallback.nomGenerique} : {}),
              ...(fallback.marque ? {marque: fallback.marque} : {}),
              ...(fallback.unite ? {unite: fallback.unite} : {}),
              ...(fallback.dateEntree ? {dateEntree: fallback.dateEntree} : {}),
              quantiteStockInitiale: fallback.quantiteStockInitiale,
              quantiteStockRestante: fallback.quantiteStockRestante,
              seuilAlerte: fallback.seuilAlerte,
              estPourVente: false,
              prixVente: 0,
              actif: fallback.actif,
              gerantEmail: fallback.gerantEmail || '',
              createdBy: auth.currentUser!.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      tx.set(vsRef, {
        id: venteService.id,
        posId: venteService.posId,
        serviceId: venteService.serviceId,
        nomService: venteService.nomService,
        categorie: venteService.categorie,
        prixStandard: 0,
        montantPaye: venteService.montantPaye,
        ...(venteService.montantSaisi !== undefined
          ? {montantSaisi: venteService.montantSaisi}
          : {}),
        ...(venteService.deviseSaisie !== undefined
          ? {deviseSaisie: venteService.deviseSaisie}
          : {}),
        ...(venteService.tauxUtilise !== undefined ? {tauxUtilise: venteService.tauxUtilise} : {}),
        ...(venteService.montantEquivFC !== undefined
          ? {montantEquivFC: venteService.montantEquivFC}
          : {}),
        ...(venteService.montantEquivUSD !== undefined
          ? {montantEquivUSD: venteService.montantEquivUSD}
          : {}),
        consommablesUtilises: venteService.consommablesUtilises,
        factureNumero: venteService.factureNumero,
        ...(venteService.numeroFacture ? {numeroFacture: venteService.numeroFacture} : {}),
        dateKey: venteService.dateKey,
        ...(venteService.dateString ? {dateString: venteService.dateString} : {}),
        ...(venteService.heureKinshasa ? {heureKinshasa: venteService.heureKinshasa} : {}),
        ...(venteService.dateAffichee ? {dateAffichee: venteService.dateAffichee} : {}),
        ...(typeof venteService.dateKinshasa === 'number'
          ? {dateKinshasa: venteService.dateKinshasa}
          : {}),
        clientNom: venteService.clientNom,
        statut: venteService.statut,
        ...(venteService.hash ? {hash: venteService.hash} : {}),
        ...(venteService.previousHash ? {previousHash: venteService.previousHash} : {}),
        ...(typeof venteService.chainIndex === 'number'
          ? {chainIndex: venteService.chainIndex}
          : {}),
        ...(venteService.source ? {source: venteService.source} : {}),
        createdBy: auth.currentUser!.uid,
        auteurNom: venteService.auteurNom,
        gerantEmail: venteService.gerantEmail || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(factureRef, {
        factureId: facture.factureId,
        numero: facture.numero,
        ...(facture.numeroFacture ? {numeroFacture: facture.numeroFacture} : {}),
        posId: facture.posId,
        posNom: facture.posNom,
        typeActivite: facture.typeActivite,
        ...(facture.typeVente ? {typeVente: facture.typeVente} : {}),
        venteId: facture.venteId,
        articleNom: facture.articleNom,
        isServiceSale: true,
        prixStandard: 0,
        montantPaye: venteService.montantPaye,
        ...(facture.monnaieRendueFC !== undefined
          ? {monnaieRendueFC: facture.monnaieRendueFC}
          : {}),
        ...(facture.monnaieRendueUSD !== undefined
          ? {monnaieRendueUSD: facture.monnaieRendueUSD}
          : {}),
        ...(facture.montantSaisi !== undefined ? {montantSaisi: facture.montantSaisi} : {}),
        ...(facture.deviseSaisie !== undefined ? {deviseSaisie: facture.deviseSaisie} : {}),
        ...(facture.tauxUtilise !== undefined ? {tauxUtilise: facture.tauxUtilise} : {}),
        ...(facture.montantEquivFC !== undefined ? {montantEquivFC: facture.montantEquivFC} : {}),
        ...(facture.montantEquivUSD !== undefined
          ? {montantEquivUSD: facture.montantEquivUSD}
          : {}),
        quantite: 1,
        prixUnitaire: venteService.montantPaye,
        montantTotal: venteService.montantPaye,
        dateKey: facture.dateKey,
        ...(facture.dateString ? {dateString: facture.dateString} : {}),
        ...(facture.heureKinshasa ? {heureKinshasa: facture.heureKinshasa} : {}),
        ...(facture.dateAffichee ? {dateAffichee: facture.dateAffichee} : {}),
        ...(typeof facture.dateKinshasa === 'number' ? {dateKinshasa: facture.dateKinshasa} : {}),
        clientNom: facture.clientNom,
        ...(facture.hash ? {hash: facture.hash} : {}),
        ...(facture.previousHash ? {previousHash: facture.previousHash} : {}),
        ...(typeof facture.chainIndex === 'number' ? {chainIndex: facture.chainIndex} : {}),
        ...(facture.source ? {source: facture.source} : {}),
        createdBy: auth.currentUser!.uid,
        gerantEmail: facture.gerantEmail || '',
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncInvitationToFirestore(inv: Invitation): Promise<void> {
  if (!auth.currentUser) return;
  const path = `invitations/${inv.inviteId}`;
  try {
    const ref = doc(db, 'invitations', inv.inviteId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        inviteId: inv.inviteId,
        posId: inv.posId,
        posNom: inv.posNom,
        typeActivite: inv.typeActivite,
        gerantUsername: inv.gerantUsername,
        role: 'GERANT',
        tokenSignature: inv.tokenSignature.slice(0, 500),
        createdBy: auth.currentUser.uid,
        expiresAtMs: inv.expiresAtMs,
        used: inv.used,
        revoked: inv.revoked,
        oneTimeUse: inv.oneTimeUse,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        used: inv.used,
        revoked: inv.revoked,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCorrectionLogToFirestore(log: LogCorrection): Promise<void> {
  if (!auth.currentUser) return;
  const path = `logs_corrections/${log.logId}`;
  try {
    await setDoc(doc(db, 'logs_corrections', log.logId), {
      logId: log.logId,
      posId: log.posId,
      cibleCollection: log.cibleCollection,
      cibleId: log.cibleId,
      action: log.action,
      raison: log.raison,
      ancienMontant: log.ancienMontant,
      nouveauMontant: log.nouveauMontant,
      auteurUid: auth.currentUser.uid,
      auteurEmail: auth.currentUser.email || JLK_BRAND.ceoEmail,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncAgentToFirestore(agent: AgentPOS): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${agent.posId}/agents/${agent.id}`;
  try {
    const ref = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      agent.posId,
      'agents',
      agent.id
    );
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: agent.id,
        posId: agent.posId,
        nomComplet: agent.nomComplet,
        fonction: agent.fonction,
        telephone: agent.telephone,
        photoUrl: agent.photoUrl || '',
        actif: agent.actif,
        gerantEmail: agent.gerantEmail || '',
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        nomComplet: agent.nomComplet,
        fonction: agent.fonction,
        telephone: agent.telephone,
        photoUrl: agent.photoUrl || '',
        actif: agent.actif,
        gerantEmail: agent.gerantEmail || '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncPointageToFirestore(pointage: PointageRecord): Promise<void> {
  if (!auth.currentUser) return;
  const path = `entreprises/${ENTREPRISE_ID}/pointsDeVente/${pointage.posId}/pointages/${pointage.id}`;
  try {
    const ref = doc(
      db,
      'entreprises',
      ENTREPRISE_ID,
      'pointsDeVente',
      pointage.posId,
      'pointages',
      pointage.id
    );
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: pointage.id,
        posId: pointage.posId,
        posNom: pointage.posNom,
        agentId: pointage.agentId,
        agentNom: pointage.agentNom,
        fonction: pointage.fonction,
        dateKey: pointage.dateKey,
        heureKinshasa: pointage.heureKinshasa,
        timestampMs: pointage.timestampMs,
        enRetard: pointage.enRetard,
        lat: pointage.lat,
        lng: pointage.lng,
        ...(typeof pointage.accuracy === 'number' ? {accuracy: pointage.accuracy} : {}),
        ...(pointage.googleMapsUrl ? {googleMapsUrl: pointage.googleMapsUrl} : {}),
        statut: pointage.statut,
        messagePointage: pointage.messagePointage,
        whatsappNotified: pointage.whatsappNotified,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncWhatsAppNotificationToFirestore(
  notif: WhatsAppNotificationRecord
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `notificationsWhatsApp/${notif.id}`;
  try {
    const ref = doc(db, 'notificationsWhatsApp', notif.id);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: notif.id,
        posId: notif.posId,
        posNom: notif.posNom,
        agentId: notif.agentId,
        agentNom: notif.agentNom,
        pointageId: notif.pointageId,
        destinataire: notif.destinataire,
        message: notif.message,
        waMeUrl: notif.waMeUrl,
        statut: notif.statut,
        dateKey: notif.dateKey,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncAlerteFraudeToFirestore(
  alerte: AlerteFraudeRecord
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `alertesFraude/${alerte.alerteId}`;
  try {
    const ref = doc(db, 'alertesFraude', alerte.alerteId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...alerte,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        resolved: Boolean(alerte.resolved),
        ...(alerte.resolvedBy ? {resolvedBy: alerte.resolvedBy} : {}),
        ...(typeof alerte.resolvedAtMs === 'number' ? {resolvedAtMs: alerte.resolvedAtMs} : {}),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncRapportFiscalToFirestore(
  rapport: RapportFiscalRecord
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `rapportsFiscaux/${rapport.rapportId}`;
  try {
    const ref = doc(db, 'rapportsFiscaux', rapport.rapportId);
    await setDoc(ref, {
      ...rapport,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeCeoFirestoreChanges(onChange: () => void): Unsubscribe {
  const user = auth.currentUser;
  if (
    !user ||
    !user.emailVerified ||
    user.email?.toLowerCase() !== JLK_BRAND.ceoEmail.toLowerCase()
  ) {
    return () => {};
  }
  // Real-time push is handled by BroadcastChannel sync; use a safe periodic refresh fallback
  // instead of a persistent Firestore WatchStream listener to avoid SDK 13.4.0 b815 unlisten races.
  const timer = window.setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    onChange();
  }, 30000);
  return () => {
    window.clearInterval(timer);
  };
}
