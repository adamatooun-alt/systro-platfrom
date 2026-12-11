import {
  db,
  auth,
  isFirebaseEnabled,
  waitForAuthReady,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  limit
} from '../firebase';
import { Product, StoreCategory, StoreShop } from '../types';
import { getAdminHeaders, safeParseJson } from './authFetch';

export interface StoreCatalogPayload {
  categories: StoreCategory[];
  shops: StoreShop[];
  products: Product[];
  source: 'firestore' | 'server';
}

function sortCategories(cats: StoreCategory[]): StoreCategory[] {
  return [...cats].sort(
    (a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || (b.createdAt || 0) - (a.createdAt || 0)
  );
}

function sortByCreatedDesc<T extends { createdAt?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function syncCatalogToServer(
  categories: StoreCategory[],
  shops: StoreShop[],
  products: Product[]
): Promise<boolean> {
  try {
    let idToken: string | undefined;
    if (isFirebaseEnabled && auth?.currentUser) {
      try {
        idToken = await auth.currentUser.getIdToken();
      } catch {
        idToken = undefined;
      }
    }
    const res = await fetch('/api/store/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        categories,
        shops,
        products,
        ...(idToken ? { idToken } : {})
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function seedCatalogToFirestore(
  categories: StoreCategory[],
  shops: StoreShop[],
  products: Product[]
): Promise<boolean> {
  if (!isFirebaseEnabled || !auth?.currentUser) return false;
  try {
    await Promise.all([
      ...categories.map(cat => setDoc(doc(db, 'store_categories', cat.id), cat, { merge: true })),
      ...shops.map(shop => setDoc(doc(db, 'store_shops', shop.id), shop, { merge: true })),
      ...products.map(prod => setDoc(doc(db, 'products', prod.id), prod, { merge: true }))
    ]);
    await setDoc(
      doc(db, 'settings', 'store_catalog_meta'),
      { initialized: true, updatedAt: Date.now() },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn('Firestore store seed/sync notice:', err);
    return false;
  }
}

export async function markStoreCatalogMetaUpdated(): Promise<void> {
  if (!isFirebaseEnabled || !auth?.currentUser) return;
  try {
    await setDoc(
      doc(db, 'settings', 'store_catalog_meta'),
      { initialized: true, updatedAt: Date.now() },
      { merge: true }
    );
  } catch {
    // Non-admin verified users won't write settings; only admins write it on admin mutations
  }
}

export async function fetchAuthoritativeStoreCatalog(options?: {
  allowServerReconcile?: boolean;
}): Promise<StoreCatalogPayload> {
  let serverCats: StoreCategory[] = [];
  let serverShops: StoreShop[] = [];
  let serverProds: Product[] = [];

  try {
    const res = await fetch('/api/store/catalog', {
      cache: 'no-store',
      credentials: 'same-origin'
    });
    const parsed = await safeParseJson<{
      success?: boolean;
      categories?: StoreCategory[];
      shops?: StoreShop[];
      products?: Product[];
    }>(res);
    if (parsed.ok && parsed.data) {
      serverCats = Array.isArray(parsed.data.categories) ? parsed.data.categories : [];
      serverShops = Array.isArray(parsed.data.shops) ? parsed.data.shops : [];
      serverProds = Array.isArray(parsed.data.products) ? parsed.data.products : [];
    }
  } catch (err) {
    console.error('Error fetching server store catalog:', err);
  }

  if (!isFirebaseEnabled) {
    return {
      categories: sortCategories(serverCats),
      shops: sortByCreatedDesc(serverShops),
      products: sortByCreatedDesc(serverProds),
      source: 'server'
    };
  }

  try {
    await waitForAuthReady();
    if (auth?.currentUser) {
      const metaSnap = await getDoc(doc(db, 'settings', 'store_catalog_meta'));
      if (metaSnap.exists() && metaSnap.data()?.initialized === true) {
        const [catsSnap, shopsSnap, prodsSnap] = await Promise.all([
          getDocs(query(collection(db, 'store_categories'), limit(200))),
          getDocs(query(collection(db, 'store_shops'), limit(500))),
          getDocs(query(collection(db, 'products'), limit(1000)))
        ]);

        const fsCats: StoreCategory[] = [];
        catsSnap.forEach((d: any) => fsCats.push({ id: d.id, ...d.data() } as StoreCategory));
        const fsShops: StoreShop[] = [];
        shopsSnap.forEach((d: any) => fsShops.push({ id: d.id, ...d.data() } as StoreShop));
        const fsProds: Product[] = [];
        prodsSnap.forEach((d: any) => fsProds.push({ id: d.id, ...d.data() } as Product));

        const sortedCats = sortCategories(fsCats);
        const sortedShops = sortByCreatedDesc(fsShops);
        const sortedProds = sortByCreatedDesc(fsProds);

        // If server restarted or diverged, reconcile server catalog silently when allowed (admin)
        if (options?.allowServerReconcile) {
          const fsDigest = JSON.stringify({
            c: sortedCats.map(c => `${c.id}:${c.arName}:${c.name}:${c.image}`),
            s: sortedShops.map(s => `${s.id}:${s.categoryId}:${s.arName}:${s.name}:${s.isOpen}`),
            p: sortedProds.map(p => `${p.id}:${p.shopId}:${p.arTitle}:${p.title}:${p.price}:${p.inStock}:${p.image}`)
          });
          const srvDigest = JSON.stringify({
            c: sortCategories(serverCats).map(c => `${c.id}:${c.arName}:${c.name}:${c.image}`),
            s: sortByCreatedDesc(serverShops).map(s => `${s.id}:${s.categoryId}:${s.arName}:${s.name}:${s.isOpen}`),
            p: sortByCreatedDesc(serverProds).map(p => `${p.id}:${p.shopId}:${p.arTitle}:${p.title}:${p.price}:${p.inStock}:${p.image}`)
          });
          if (fsDigest !== srvDigest) {
            await syncCatalogToServer(sortedCats, sortedShops, sortedProds);
          }
        }

        return {
          categories: sortedCats,
          shops: sortedShops,
          products: sortedProds,
          source: 'firestore'
        };
      }
    }
  } catch (err) {
    console.warn('Firestore catalog read notice (using server catalog):', err);
  }

  return {
    categories: sortCategories(serverCats),
    shops: sortByCreatedDesc(serverShops),
    products: sortByCreatedDesc(serverProds),
    source: 'server'
  };
}
