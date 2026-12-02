import {useCallback, useEffect, useState} from 'react';
import {doc, getDoc} from 'firebase/firestore';
import {auth, db} from '../firebase';
import {syncTauxChangeToFirestore} from '../services/firestoreSync';
import {jlkApi} from '../services/jlkApi';
import {loadCachedTauxChange, saveCachedTauxChange} from '../services/offlineDb';
import {JLK_BRAND, TauxChangeConfig, UserSession} from '../types/jlk';

const ENTREPRISE_ID = JLK_BRAND.entrepriseId;

export function useTauxChange(
  session: UserSession | null,
  isOnline: boolean,
  fallbackFromServer?: TauxChangeConfig | null
) {
  const [tauxChange, setTauxChange] = useState<TauxChangeConfig | null>(
    fallbackFromServer ?? null
  );
  const [loadingRate, setLoadingRate] = useState<boolean>(true);
  const [savingRate, setSavingRate] = useState<boolean>(false);
  const [rateError, setRateError] = useState<string | null>(null);

  // Hydrate immediately from encrypted Dexie configTaux table (never resets to 0 or 2800)
  useEffect(() => {
    let active = true;
    loadCachedTauxChange()
      .then((cached) => {
        if (!active) return;
        if (cached && cached.tauxFCpour1USD > 0) {
          setTauxChange((prev) => {
            if (!prev || !(prev.tauxFCpour1USD > 0)) return cached;
            return cached.updatedAtMs >= prev.updatedAtMs ? cached : prev;
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Sync from server fallback whenever workspace/overview includes tauxChange
  useEffect(() => {
    if (fallbackFromServer === undefined) return;
    if (fallbackFromServer && fallbackFromServer.tauxFCpour1USD > 0) {
      setTauxChange(fallbackFromServer);
      void saveCachedTauxChange(fallbackFromServer);
      setLoadingRate(false);
    }
  }, [fallbackFromServer]);

  const refreshTauxChange = useCallback(async () => {
    if (!session) {
      setLoadingRate(false);
      return;
    }
    try {
      const res = await jlkApi.fetchTauxChange(session);
      if (res.tauxChange && res.tauxChange.tauxFCpour1USD > 0) {
        setTauxChange(res.tauxChange);
        await saveCachedTauxChange(res.tauxChange);
      } else {
        setTauxChange((prev) => (prev && prev.tauxFCpour1USD > 0 ? prev : res.tauxChange));
      }
      setRateError(null);
    } catch (err) {
      if (isOnline) {
        setRateError(
          err instanceof Error ? err.message : 'Erreur chargement taux de change'
        );
      }
    } finally {
      setLoadingRate(false);
    }
  }, [session, isOnline]);

  useEffect(() => {
    void refreshTauxChange();
  }, [refreshTauxChange]);

  // One-shot Firestore read on /entreprises/JLK/config/tauxChange for verified CEO
  useEffect(() => {
    const fbUser = auth.currentUser;
    if (
      !session ||
      session.authMode !== 'firebase-google' ||
      !fbUser ||
      !fbUser.emailVerified ||
      fbUser.email?.toLowerCase() !== JLK_BRAND.ceoEmail.toLowerCase()
    ) {
      return;
    }

    let cancelled = false;
    const syncOnce = async () => {
      try {
        const refMain = doc(db, 'entreprises', ENTREPRISE_ID, 'config', 'tauxChange');
        const snap = await getDoc(refMain);
        if (cancelled || !snap.exists()) return;
        const data = snap.data() as Partial<TauxChangeConfig>;
        if (typeof data.tauxFCpour1USD === 'number' && data.tauxFCpour1USD > 0) {
          const normalized: TauxChangeConfig = {
            id: 'tauxChange',
            tauxFCpour1USD: data.tauxFCpour1USD,
            dateDerniereModification:
              data.dateDerniereModification || new Date().toISOString(),
            modifiePar: data.modifiePar || JLK_BRAND.ceoEmail,
            historique: Array.isArray(data.historique) ? data.historique : [],
            updatedAtMs: Date.now(),
          };
          setTauxChange((prev) => {
            if (
              prev &&
              prev.tauxFCpour1USD === normalized.tauxFCpour1USD &&
              prev.historique.length >= normalized.historique.length
            ) {
              return prev;
            }
            return normalized;
          });
          void saveCachedTauxChange(normalized);
          setLoadingRate(false);
        }
      } catch {
        // Primary rate state is served via localEmpireStore + Dexie cache + BroadcastChannel
      }
    };

    void syncOnce();

    return () => {
      cancelled = true;
    };
  }, [session]);

  const saveTauxChange = useCallback(
    async (tauxFCpour1USD: number): Promise<TauxChangeConfig> => {
      if (!session || session.role !== 'CEO') {
        throw new Error('Modification du taux réservée au CEO.');
      }
      setSavingRate(true);
      setRateError(null);
      try {
        const res = await jlkApi.updateTauxChange(session, tauxFCpour1USD);
        setTauxChange(res.tauxChange);
        await saveCachedTauxChange(res.tauxChange);
        await syncTauxChangeToFirestore(res.tauxChange).catch(() => {});
        return res.tauxChange;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Échec mise à jour taux de change';
        setRateError(msg);
        throw err;
      } finally {
        setSavingRate(false);
      }
    },
    [session]
  );

  const tauxRate =
    tauxChange && tauxChange.tauxFCpour1USD > 0 ? tauxChange.tauxFCpour1USD : 0;
  const isRateConfigured = tauxRate > 0;

  return {
    tauxChange,
    tauxRate,
    isRateConfigured,
    loadingRate,
    savingRate,
    rateError,
    saveTauxChange,
    refreshTauxChange,
  };
}
