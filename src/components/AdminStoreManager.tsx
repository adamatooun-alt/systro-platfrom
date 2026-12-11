import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingBag,
  FolderTree,
  Store,
  Package,
  Plus,
  Edit3,
  Trash2,
  Search,
  Upload,
  X,
  Check,
  MapPin,
  Phone,
  Image as ImageIcon,
  RefreshCw,
  Plane,
  Cloud,
  CheckCircle2
} from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { db, auth, isFirebaseEnabled, onAuthReady, doc, setDoc, deleteDoc, collection, onSnapshot, updateDoc } from '../firebase';
import { Product, StoreCategory, StoreShop, StoreOrder, StoreOrderStatus } from '../types';
import { clearAdminToken, getAdminHeaders, safeParseJson } from '../utils/authFetch';
import {
  fetchAuthoritativeStoreCatalog,
  markStoreCatalogMetaUpdated,
  seedCatalogToFirestore
} from '../utils/storeCatalogSync';

interface AdminStoreManagerProps {
  lang: string;
  triggerToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onSessionExpired?: () => void;
}

const DEFAULT_FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=800&q=80';

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const AdminStoreManager: React.FC<AdminStoreManagerProps> = ({ lang, triggerToast, onSessionExpired }) => {
  const isAr = lang === 'ar';
  const [activeSubTab, setActiveSubTab] = useState<'categories' | 'shops' | 'products' | 'orders'>('categories');

  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [shops, setShops] = useState<StoreShop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(false);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(() => auth?.currentUser?.email || null);
  const [linkingCloud, setLinkingCloud] = useState<boolean>(false);

  // Image upload state
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);

  // --- Category Form & Edit State ---
  const [catArName, setCatArName] = useState('');
  const [catEnName, setCatEnName] = useState('');
  const [catArDesc, setCatArDesc] = useState('');
  const [catImage, setCatImage] = useState('');
  const [catSortOrder, setCatSortOrder] = useState<number>(1);
  const [savingCat, setSavingCat] = useState(false);

  const [editingCategory, setEditingCategory] = useState<StoreCategory | null>(null);
  const [editCatArName, setEditCatArName] = useState('');
  const [editCatEnName, setEditCatEnName] = useState('');
  const [editCatArDesc, setEditCatArDesc] = useState('');
  const [editCatImage, setEditCatImage] = useState('');
  const [editCatSortOrder, setEditCatSortOrder] = useState<number>(1);

  // --- Shop Form & Edit State ---
  const [shopCategoryId, setShopCategoryId] = useState('');
  const [shopArName, setShopArName] = useState('');
  const [shopEnName, setShopEnName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopLocation, setShopLocation] = useState('');
  const [shopArDesc, setShopArDesc] = useState('');
  const [shopImage, setShopImage] = useState('');
  const [shopIsOpen, setShopIsOpen] = useState(true);
  const [shopFilterCatId, setShopFilterCatId] = useState('all');
  const [savingShop, setSavingShop] = useState(false);

  const [editingShop, setEditingShop] = useState<StoreShop | null>(null);
  const [editShopCategoryId, setEditShopCategoryId] = useState('');
  const [editShopArName, setEditShopArName] = useState('');
  const [editShopEnName, setEditShopEnName] = useState('');
  const [editShopPhone, setEditShopPhone] = useState('');
  const [editShopLocation, setEditShopLocation] = useState('');
  const [editShopArDesc, setEditShopArDesc] = useState('');
  const [editShopImage, setEditShopImage] = useState('');
  const [editShopIsOpen, setEditShopIsOpen] = useState(true);

  // --- Product Form & Edit State ---
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodShopId, setProdShopId] = useState('');
  const [prodArTitle, setProdArTitle] = useState('');
  const [prodEnTitle, setProdEnTitle] = useState('');
  const [prodPrice, setProdPrice] = useState<number>(100);
  const [prodImage, setProdImage] = useState('');
  const [prodArDesc, setProdArDesc] = useState('');
  const [prodInStock, setProdInStock] = useState(true);
  const [savingProd, setSavingProd] = useState(false);

  const [prodFilterCatId, setProdFilterCatId] = useState('all');
  const [prodFilterShopId, setProdFilterShopId] = useState('all');
  const [productSearch, setProductSearch] = useState('');

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editProdCategoryId, setEditProdCategoryId] = useState('');
  const [editProdShopId, setEditProdShopId] = useState('');
  const [editProdArTitle, setEditProdArTitle] = useState('');
  const [editProdEnTitle, setEditProdEnTitle] = useState('');
  const [editProdPrice, setEditProdPrice] = useState<number>(0);
  const [editProdImage, setEditProdImage] = useState('');
  const [editProdArDesc, setEditProdArDesc] = useState('');
  const [editProdInStock, setEditProdInStock] = useState(true);

  // --- Store Orders State ---
  const [storeOrders, setStoreOrders] = useState<StoreOrder[]>([]);
  const [storeOrderSearch, setStoreOrderSearch] = useState('');
  const [storeOrderStatusFilter, setStoreOrderStatusFilter] = useState<string>('all');
  const [droneOrderOnlyFilter, setDroneOrderOnlyFilter] = useState<boolean>(false);

  const notifyStoreUpdated = () => {
    window.dispatchEvent(new CustomEvent('systro_store_updated'));
  };

  const handleAuthFailure = (status: number) => {
    if (status === 401 || status === 403) {
      clearAdminToken();
      onSessionExpired?.();
      triggerToast(
        isAr
          ? 'انتهت جلسة الإدارة، يرجى إعادة فتح لوحة الإدارة برمز المرور.'
          : 'Admin session expired. Please unlock Admin Panel again.',
        'error'
      );
      return true;
    }
    return false;
  };

  const fetchCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const result = await fetchAuthoritativeStoreCatalog({ allowServerReconcile: true });
      setCategories(result.categories);
      setShops(result.shops);
      setProducts(result.products);

      if (result.categories.length > 0) {
        setShopCategoryId(prev => (prev && result.categories.some(c => c.id === prev) ? prev : result.categories[0].id));
        setProdCategoryId(prev => (prev && result.categories.some(c => c.id === prev) ? prev : result.categories[0].id));
      }

      if (result.source === 'server' && isFirebaseEnabled && auth?.currentUser && result.categories.length > 0) {
        await seedCatalogToFirestore(result.categories, result.shops, result.products);
      }
    } catch (err) {
      console.error('Error loading store catalog:', err);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/store/orders', {
        credentials: 'same-origin',
        headers: getAdminHeaders(),
        cache: 'no-store'
      });
      const parsed = await safeParseJson<{ success?: boolean; orders?: StoreOrder[] }>(res);
      if (parsed.ok && parsed.data && Array.isArray(parsed.data.orders)) {
        setStoreOrders(prev => {
          const map = new Map<string, StoreOrder>();
          prev.forEach(o => map.set(o.id, o));
          parsed.data!.orders!.forEach(o => map.set(o.id, o));
          return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        });
      }
    } catch {
      // ignore if Firebase fallback handles it
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
    fetchOrders();
  }, [fetchCatalog, fetchOrders]);

  useEffect(() => {
    const unsub = onAuthReady((fbUser) => {
      setCloudUserEmail(fbUser?.email || null);
      if (fbUser) {
        fetchCatalog();
      }
    });
    return () => unsub();
  }, [fetchCatalog]);

  const handleLinkCloudSync = async () => {
    if (!isFirebaseEnabled) return;
    setLinkingCloud(true);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      if (result?.user) {
        setCloudUserEmail(result.user.email || null);
        // Push current live edits into Firestore so nothing edited so far is lost
        await seedCatalogToFirestore(categories, shops, products);
        try {
          const vaultRes = await fetch('/api/admin/vault-export', {
            credentials: 'same-origin',
            headers: getAdminHeaders()
          });
          const vaultJson = await safeParseJson<{ cred?: any }>(vaultRes);
          if (vaultJson.ok && vaultJson.data?.cred) {
            await setDoc(doc(db, 'admins', 'passcode_vault'), vaultJson.data.cred, { merge: true });
          }
        } catch {
          // ignore vault sync failure
        }
        triggerToast(
          isAr ? 'تم ربط الحفظ السحابي الدائم بنجاح ☁️✅' : 'Permanent cloud sync enabled ☁️✅',
          'success'
        );
      }
    } catch {
      triggerToast(
        isAr ? 'تعذر إكمال الربط السحابي عبر Google في هذه النافذة.' : 'Could not complete Google cloud link.',
        'warning'
      );
    } finally {
      setLinkingCloud(false);
    }
  };

  // Also keep Firestore store_orders synced when Firebase is configured
  useEffect(() => {
    if (!isFirebaseEnabled || !cloudUserEmail) return;
    const unsub = onSnapshot(collection(db, 'store_orders'), (snapshot: any) => {
      const list: StoreOrder[] = [];
      snapshot.forEach((d: any) => list.push({ id: d.id, ...d.data() } as StoreOrder));
      setStoreOrders(prev => {
        const map = new Map<string, StoreOrder>();
        prev.forEach(o => map.set(o.id, o));
        list.forEach(o => map.set(o.id, o));
        return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });
    }, () => {});
    return () => unsub();
  }, [cloudUserEmail]);

  // Keep prodShopId aligned when prodCategoryId changes
  useEffect(() => {
    const matchingShops = shops.filter(s => s.categoryId === prodCategoryId);
    if (matchingShops.length > 0) {
      if (!matchingShops.some(s => s.id === prodShopId)) {
        setProdShopId(matchingShops[0].id);
      }
    } else {
      setProdShopId('');
    }
  }, [prodCategoryId, shops, prodShopId]);

  // Keep editProdShopId aligned when editProdCategoryId changes
  useEffect(() => {
    if (!editingProduct) return;
    const matchingShops = shops.filter(s => s.categoryId === editProdCategoryId);
    if (matchingShops.length > 0 && !matchingShops.some(s => s.id === editProdShopId)) {
      setEditProdShopId(matchingShops[0].id);
    }
  }, [editProdCategoryId, shops, editingProduct, editProdShopId]);

  const handleImageFileUpload = async (
    file: File | undefined,
    targetKey: string,
    onSuccessUrl: (url: string) => void
  ) => {
    if (!file) return;
    setUploadingTarget(targetKey);
    try {
      const dataUrl = await compressImageFile(file);
      const res = await fetch('/api/store/upload-image', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ dataUrl })
      });
      const parsed = await safeParseJson<{ success?: boolean; url?: string; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.url) {
        if (!handleAuthFailure(parsed.status)) {
          triggerToast(parsed.data?.error || (isAr ? 'فشل رفع الصورة!' : 'Image upload failed!'), 'error');
        }
        return;
      }
      onSuccessUrl(parsed.data.url);
      triggerToast(isAr ? 'تم رفع الصورة وتجهيزها بنجاح 📸' : 'Image uploaded successfully 📸', 'success');
    } catch (err) {
      console.error('Image upload error:', err);
      triggerToast(isAr ? 'تعذر معالجة أو رفع الصورة المختارة.' : 'Failed to process selected image.', 'error');
    } finally {
      setUploadingTarget(null);
    }
  };

  // --- CATEGORY HANDLERS ---
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catArName.trim() && !catEnName.trim()) {
      triggerToast(isAr ? 'يرجى إدخال اسم التصنيف!' : 'Please enter category name!', 'warning');
      return;
    }
    setSavingCat(true);
    try {
      const res = await fetch('/api/store/categories', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          arName: catArName.trim() || catEnName.trim(),
          name: catEnName.trim() || catArName.trim(),
          arDescription: catArDesc.trim(),
          description: catArDesc.trim(),
          image: catImage.trim(),
          sortOrder: Number(catSortOrder) || categories.length + 1
        })
      });
      const parsed = await safeParseJson<{ category?: StoreCategory; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.category) {
        if (!handleAuthFailure(parsed.status)) {
          triggerToast(parsed.data?.error || (isAr ? 'فشل إضافة التصنيف!' : 'Failed to add category!'), 'error');
        }
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          await setDoc(doc(db, 'store_categories', parsed.data.category.id), parsed.data.category);
          await markStoreCatalogMetaUpdated();
        } catch (err) {
          console.warn('Firestore category save notice:', err);
        }
      }
      setCatArName('');
      setCatEnName('');
      setCatArDesc('');
      setCatImage('');
      setCatSortOrder(categories.length + 2);
      await fetchCatalog();
      notifyStoreUpdated();
      triggerToast(isAr ? 'تمت إضافة التصنيف بنجاح ✅' : 'Category added successfully ✅', 'success');
    } finally {
      setSavingCat(false);
    }
  };

  const openEditCategory = (cat: StoreCategory) => {
    setEditingCategory(cat);
    setEditCatArName(cat.arName || cat.name);
    setEditCatEnName(cat.name || '');
    setEditCatArDesc(cat.arDescription || cat.description || '');
    setEditCatImage(cat.image || '');
    setEditCatSortOrder(cat.sortOrder ?? 1);
  };

  const handleSaveCategoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    if (!editCatArName.trim() && !editCatEnName.trim()) return;
    setSavingCat(true);
    try {
      const res = await fetch(`/api/store/categories/${encodeURIComponent(editingCategory.id)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          arName: editCatArName.trim() || editCatEnName.trim(),
          name: editCatEnName.trim() || editCatArName.trim(),
          arDescription: editCatArDesc.trim(),
          description: editCatArDesc.trim(),
          image: editCatImage.trim(),
          sortOrder: Number(editCatSortOrder) || 1
        })
      });
      const parsed = await safeParseJson<{ category?: StoreCategory; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.category) {
        if (!handleAuthFailure(parsed.status)) {
          triggerToast(parsed.data?.error || (isAr ? 'فشل تعديل التصنيف!' : 'Failed to update category!'), 'error');
        }
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          const updatedCat = parsed.data.category;
          await setDoc(doc(db, 'store_categories', updatedCat.id), updatedCat, { merge: true });
          const affectedProducts = products.filter(p => p.categoryId === updatedCat.id);
          await Promise.all(
            affectedProducts.map(p =>
              updateDoc(doc(db, 'products', p.id), { category: updatedCat.name, arCategory: updatedCat.arName })
            )
          );
          await markStoreCatalogMetaUpdated();
        } catch (err) {
          console.warn('Firestore category update notice:', err);
        }
      }
      setEditingCategory(null);
      await fetchCatalog();
      notifyStoreUpdated();
      triggerToast(isAr ? 'تم تحديث التصنيف بنجاح ✏️' : 'Category updated ✏️', 'success');
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: StoreCategory) => {
    const childShops = shops.filter(s => s.categoryId === cat.id);
    const childProducts = products.filter(p => p.categoryId === cat.id || childShops.some(s => s.id === p.shopId));
    const confirmMsg = isAr
      ? `هل تريد حذف تصنيف "${cat.arName || cat.name}"؟${childShops.length > 0 || childProducts.length > 0 ? `\nسيتم أيضاً حذف ${childShops.length} محل و ${childProducts.length} منتج مرتبط به.` : ''}`
      : `Delete category "${cat.name}"?${childShops.length > 0 ? ` This also deletes ${childShops.length} shops and ${childProducts.length} products.` : ''}`;
    if (!window.confirm(confirmMsg)) return;

    const res = await fetch(`/api/store/categories/${encodeURIComponent(cat.id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: getAdminHeaders()
    });
    const parsed = await safeParseJson<{ error?: string }>(res);
    if (!parsed.ok) {
      if (!handleAuthFailure(parsed.status)) {
        triggerToast(parsed.data?.error || (isAr ? 'فشل حذف التصنيف!' : 'Failed to delete category!'), 'error');
      }
      return;
    }
    if (isFirebaseEnabled && auth?.currentUser) {
      try {
        await Promise.all([
          deleteDoc(doc(db, 'store_categories', cat.id)),
          ...childShops.map(s => deleteDoc(doc(db, 'store_shops', s.id))),
          ...childProducts.map(p => deleteDoc(doc(db, 'products', p.id)))
        ]);
        await markStoreCatalogMetaUpdated();
      } catch (err) {
        console.warn('Firestore category delete notice:', err);
      }
    }
    await fetchCatalog();
    notifyStoreUpdated();
    triggerToast(isAr ? 'تم حذف التصنيف بنجاح 🗑️' : 'Category deleted 🗑️', 'info');
  };

  // --- SHOP HANDLERS ---
  const handleAddShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopCategoryId || (!shopArName.trim() && !shopEnName.trim())) {
      triggerToast(isAr ? 'يرجى اختيار التصنيف وإدخال اسم المحل!' : 'Please select category and enter shop name!', 'warning');
      return;
    }
    setSavingShop(true);
    try {
      const res = await fetch('/api/store/shops', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          categoryId: shopCategoryId,
          arName: shopArName.trim() || shopEnName.trim(),
          name: shopEnName.trim() || shopArName.trim(),
          phone: shopPhone.trim(),
          location: shopLocation.trim(),
          arDescription: shopArDesc.trim(),
          description: shopArDesc.trim(),
          image: shopImage.trim(),
          isOpen: shopIsOpen
        })
      });
      const parsed = await safeParseJson<{ shop?: StoreShop; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.shop) {
        if (!handleAuthFailure(parsed.status)) {
          triggerToast(parsed.data?.error || (isAr ? 'فشل إضافة المحل!' : 'Failed to add shop!'), 'error');
        }
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          await setDoc(doc(db, 'store_shops', parsed.data.shop.id), parsed.data.shop);
          await markStoreCatalogMetaUpdated();
        } catch (err) {
          console.warn('Firestore shop save notice:', err);
        }
      }
      setShopArName('');
      setShopEnName('');
      setShopPhone('');
      setShopLocation('');
      setShopArDesc('');
      setShopImage('');
      setShopIsOpen(true);
      await fetchCatalog();
      notifyStoreUpdated();
      triggerToast(isAr ? 'تمت إضافة المحل بنجاح 🏪' : 'Shop added successfully 🏪', 'success');
    } finally {
      setSavingShop(false);
    }
  };

  const openEditShop = (shop: StoreShop) => {
    setEditingShop(shop);
    setEditShopCategoryId(shop.categoryId);
    setEditShopArName(shop.arName || shop.name);
    setEditShopEnName(shop.name || '');
    setEditShopPhone(shop.phone || '');
    setEditShopLocation(shop.location || '');
    setEditShopArDesc(shop.arDescription || shop.description || '');
    setEditShopImage(shop.image || '');
    setEditShopIsOpen(shop.isOpen !== false);
  };

  const handleSaveShopEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShop) return;
    if (!editShopCategoryId || (!editShopArName.trim() && !editShopEnName.trim())) return;
    setSavingShop(true);
    try {
      const res = await fetch(`/api/store/shops/${encodeURIComponent(editingShop.id)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          categoryId: editShopCategoryId,
          arName: editShopArName.trim() || editShopEnName.trim(),
          name: editShopEnName.trim() || editShopArName.trim(),
          phone: editShopPhone.trim(),
          location: editShopLocation.trim(),
          arDescription: editShopArDesc.trim(),
          description: editShopArDesc.trim(),
          image: editShopImage.trim(),
          isOpen: editShopIsOpen
        })
      });
      const parsed = await safeParseJson<{ shop?: StoreShop; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.shop) {
        if (!handleAuthFailure(parsed.status)) {
          triggerToast(parsed.data?.error || (isAr ? 'فشل تعديل المحل!' : 'Failed to update shop!'), 'error');
        }
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          const updatedShop = parsed.data.shop;
          await setDoc(doc(db, 'store_shops', updatedShop.id), updatedShop, { merge: true });
          const parentCat = categories.find(c => c.id === updatedShop.categoryId);
          const childProducts = products.filter(p => p.shopId === updatedShop.id);
          await Promise.all(
            childProducts.map(p =>
              updateDoc(doc(db, 'products', p.id), {
                categoryId: updatedShop.categoryId,
                category: parentCat?.name || p.category,
                arCategory: parentCat?.arName || p.arCategory
              })
            )
          );
          await markStoreCatalogMetaUpdated();
        } catch (err) {
          console.warn('Firestore shop update notice:', err);
        }
      }
      setEditingShop(null);
      await fetchCatalog();
      notifyStoreUpdated();
      triggerToast(isAr ? 'تم تحديث بيانات المحل بنجاح ✏️' : 'Shop updated ✏️', 'success');
    } finally {
      setSavingShop(false);
    }
  };

  const handleDeleteShop = async (shop: StoreShop) => {
    const childProducts = products.filter(p => p.shopId === shop.id);
    const confirmMsg = isAr
      ? `هل تريد حذف محل "${shop.arName || shop.name}"؟${childProducts.length > 0 ? `\nسيتم أيضاً حذف ${childProducts.length} منتج بداخله.` : ''}`
      : `Delete shop "${shop.name}"?${childProducts.length > 0 ? ` This also deletes ${childProducts.length} products.` : ''}`;
    if (!window.confirm(confirmMsg)) return;

    const res = await fetch(`/api/store/shops/${encodeURIComponent(shop.id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: getAdminHeaders()
    });
    const parsed = await safeParseJson<{ error?: string }>(res);
    if (!parsed.ok) {
      if (!handleAuthFailure(parsed.status)) {
        triggerToast(parsed.data?.error || (isAr ? 'فشل حذف المحل!' : 'Failed to delete shop!'), 'error');
      }
      return;
    }
    if (isFirebaseEnabled && auth?.currentUser) {
      try {
        await Promise.all([
          deleteDoc(doc(db, 'store_shops', shop.id)),
          ...childProducts.map(p => deleteDoc(doc(db, 'products', p.id)))
        ]);
        await markStoreCatalogMetaUpdated();
      } catch (err) {
        console.warn('Firestore shop delete notice:', err);
      }
    }
    await fetchCatalog();
    notifyStoreUpdated();
    triggerToast(isAr ? 'تم حذف المحل بنجاح 🗑️' : 'Shop deleted 🗑️', 'info');
  };

  // --- PRODUCT HANDLERS ---
  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodShopId || (!prodArTitle.trim() && !prodEnTitle.trim()) || Number(prodPrice) < 0) {
      triggerToast(
        isAr ? 'يرجى اختيار المحل وإدخال اسم المنتج وسعر صحيح!' : 'Please select shop, title, and valid price!',
        'warning'
      );
      return;
    }
    setSavingProd(true);
    try {
      const res = await fetch('/api/store/products', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          shopId: prodShopId,
          arTitle: prodArTitle.trim() || prodEnTitle.trim(),
          title: prodEnTitle.trim() || prodArTitle.trim(),
          price: Number(prodPrice),
          image: prodImage.trim(),
          arDescription: prodArDesc.trim(),
          description: prodArDesc.trim(),
          inStock: prodInStock
        })
      });
      const parsed = await safeParseJson<{ product?: Product; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.product) {
        if (!handleAuthFailure(parsed.status)) {
          triggerToast(parsed.data?.error || (isAr ? 'فشل إضافة المنتج!' : 'Failed to add product!'), 'error');
        }
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          await setDoc(doc(db, 'products', parsed.data.product.id), parsed.data.product);
          await markStoreCatalogMetaUpdated();
        } catch (err) {
          console.warn('Firestore product save notice:', err);
        }
      }
      setProdArTitle('');
      setProdEnTitle('');
      setProdPrice(100);
      setProdImage('');
      setProdArDesc('');
      setProdInStock(true);
      await fetchCatalog();
      notifyStoreUpdated();
      triggerToast(isAr ? 'تمت إضافة المنتج للمحل بنجاح 🎉' : 'Product added to shop 🎉', 'success');
    } finally {
      setSavingProd(false);
    }
  };

  const openEditProduct = (p: Product) => {
    const matchedShop = shops.find(s => s.id === p.shopId);
    setEditingProduct(p);
    setEditProdCategoryId(matchedShop?.categoryId || p.categoryId || categories[0]?.id || '');
    setEditProdShopId(p.shopId || matchedShop?.id || shops[0]?.id || '');
    setEditProdArTitle(p.arTitle || p.title);
    setEditProdEnTitle(p.title || '');
    setEditProdPrice(Number(p.price) || 0);
    setEditProdImage(p.image || '');
    setEditProdArDesc(p.arDescription || p.description || '');
    setEditProdInStock(p.inStock !== false);
  };

  const handleSaveProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    if (!editProdShopId || (!editProdArTitle.trim() && !editProdEnTitle.trim()) || Number(editProdPrice) < 0) {
      triggerToast(isAr ? 'يرجى التحقق من البيانات والسعر!' : 'Please enter valid details and price!', 'warning');
      return;
    }
    setSavingProd(true);
    try {
      const res = await fetch(`/api/store/products/${encodeURIComponent(editingProduct.id)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          shopId: editProdShopId,
          arTitle: editProdArTitle.trim() || editProdEnTitle.trim(),
          title: editProdEnTitle.trim() || editProdArTitle.trim(),
          price: Number(editProdPrice),
          image: editProdImage.trim(),
          arDescription: editProdArDesc.trim(),
          description: editProdArDesc.trim(),
          inStock: editProdInStock
        })
      });
      const parsed = await safeParseJson<{ product?: Product; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.product) {
        if (!handleAuthFailure(parsed.status)) {
          triggerToast(parsed.data?.error || (isAr ? 'فشل تعديل المنتج!' : 'Failed to update product!'), 'error');
        }
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          await setDoc(doc(db, 'products', parsed.data.product.id), parsed.data.product, { merge: true });
          await markStoreCatalogMetaUpdated();
        } catch (err) {
          console.warn('Firestore product update notice:', err);
        }
      }
      setEditingProduct(null);
      await fetchCatalog();
      notifyStoreUpdated();
      triggerToast(isAr ? 'تم تحديث المنتج والسعر والصورة بنجاح ✏️' : 'Product updated successfully ✏️', 'success');
    } finally {
      setSavingProd(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    const title = p.arTitle || p.title;
    if (!window.confirm(isAr ? `هل أنت متأكد من حذف المنتج "${title}"؟` : `Delete "${title}"?`)) return;

    const res = await fetch(`/api/store/products/${encodeURIComponent(p.id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: getAdminHeaders()
    });
    const parsed = await safeParseJson<{ error?: string }>(res);
    if (!parsed.ok) {
      if (!handleAuthFailure(parsed.status)) {
        triggerToast(parsed.data?.error || (isAr ? 'فشل حذف المنتج!' : 'Failed to delete product!'), 'error');
      }
      return;
    }
    if (isFirebaseEnabled && auth?.currentUser) {
      try {
        await deleteDoc(doc(db, 'products', p.id));
        await markStoreCatalogMetaUpdated();
      } catch (err) {
        console.warn('Firestore product delete notice:', err);
      }
    }
    await fetchCatalog();
    notifyStoreUpdated();
    triggerToast(isAr ? 'تم حذف المنتج من المتجر 🗑️' : 'Product deleted 🗑️', 'info');
  };

  // --- ORDER HANDLERS ---
  const handleUpdateOrderStatus = async (orderId: string, newStatus: StoreOrderStatus) => {
    try {
      const res = await fetch(`/api/store/orders/${encodeURIComponent(orderId)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: getAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status: newStatus })
      });
      if (!res.ok) {
        handleAuthFailure(res.status);
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          await updateDoc(doc(db, 'store_orders', orderId), { status: newStatus });
        } catch {}
      }
      setStoreOrders(prev => prev.map(o => (o.id === orderId ? { ...o, status: newStatus } : o)));
      triggerToast(isAr ? `تم تحديث حالة الطلب #${orderId} بنجاح!` : `Updated order #${orderId}!`, 'success');
    } catch {
      triggerToast(isAr ? 'فشل تحديث حالة الطلب!' : 'Failed to update order status!', 'error');
    }
  };

  const handleDeleteStoreOrder = async (orderId: string) => {
    if (!window.confirm(isAr ? `هل تريد حذف الطلب #${orderId}؟` : `Delete order #${orderId}?`)) return;
    try {
      const res = await fetch(`/api/store/orders/${encodeURIComponent(orderId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: getAdminHeaders()
      });
      if (!res.ok) {
        handleAuthFailure(res.status);
        return;
      }
      if (isFirebaseEnabled && auth?.currentUser) {
        try {
          await deleteDoc(doc(db, 'store_orders', orderId));
        } catch {}
      }
      setStoreOrders(prev => prev.filter(o => o.id !== orderId));
      triggerToast(isAr ? 'تم حذف الطلب 🗑️' : 'Order deleted 🗑️', 'info');
    } catch {
      triggerToast(isAr ? 'فشل حذف الطلب!' : 'Failed to delete order!', 'error');
    }
  };

  const shopsInSelectedProdCat = shops.filter(s => s.categoryId === prodCategoryId);
  const shopsInEditProdCat = shops.filter(s => s.categoryId === editProdCategoryId);

  const filteredShops = shops.filter(s => shopFilterCatId === 'all' || s.categoryId === shopFilterCatId);
  const filteredProducts = products.filter(p => {
    if (prodFilterCatId !== 'all' && p.categoryId !== prodFilterCatId) return false;
    if (prodFilterShopId !== 'all' && p.shopId !== prodFilterShopId) return false;
    if (productSearch.trim()) {
      const q = productSearch.toLowerCase();
      return (p.arTitle || '').toLowerCase().includes(q) || (p.title || '').toLowerCase().includes(q);
    }
    return true;
  });

  const filteredStoreOrders = storeOrders.filter(ord => {
    const q = storeOrderSearch.toLowerCase();
    const matchesSearch =
      !q ||
      ord.id.toLowerCase().includes(q) ||
      ord.customerName.toLowerCase().includes(q) ||
      ord.customerPhone.toLowerCase().includes(q) ||
      (ord.customerAddress || '').toLowerCase().includes(q);
    const matchesStatus = storeOrderStatusFilter === 'all' || ord.status === storeOrderStatusFilter;
    const matchesDrone =
      !droneOrderOnlyFilter ||
      ord.items?.some(item =>
        (item.title || '').toLowerCase().includes('drone') ||
        (item.arTitle || '').includes('درون') ||
        (item.arTitle || '').includes('طائرة')
      );
    return matchesSearch && matchesStatus && matchesDrone;
  });

  const renderImagePicker = (
    label: string,
    value: string,
    onChange: (val: string) => void,
    uploadKey: string
  ) => (
    <div className="space-y-1.5">
      <label className="text-[11px] font-black text-slate-600 block">{label}</label>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
          {value ? (
            <img
              src={value}
              alt="Preview"
              className="w-full h-full object-cover"
              onError={e => {
                (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE;
              }}
            />
          ) : (
            <ImageIcon className="w-5 h-5 text-slate-400" />
          )}
        </div>
        <input
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="https://... أو ارفع صورة من جهازك"
          dir="ltr"
          className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-500 outline-none"
        />
        <label className="px-3.5 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-xl text-xs font-black cursor-pointer flex items-center justify-center gap-1.5 shrink-0 transition-colors">
          <Upload className="w-3.5 h-3.5" />
          <span>
            {uploadingTarget === uploadKey
              ? (isAr ? 'جاري الرفع...' : 'Uploading...')
              : (isAr ? 'رفع صورة' : 'Upload')}
          </span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploadingTarget === uploadKey}
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              handleImageFileUpload(f, uploadKey, onChange);
            }}
          />
        </label>
      </div>
    </div>
  );

  return (
    <div className="p-5 sm:p-6 bg-white border border-slate-200 shadow-sm rounded-3xl space-y-6 text-slate-900 text-right rtl:text-right ltr:text-left">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-amber-500" />
            <span>{isAr ? 'إدارة المتجر الشاملة (التصنيفات ← المحلات ← المنتجات)' : 'Store Catalog & Orders Management'}</span>
          </h3>
          <p className="text-xs text-slate-500 font-semibold">
            {isAr
              ? 'أضف وعدّل واحذف التصنيفات والمحلات والمنتجات، مع رفع الصور وتحديث الأسعار ليظهر مباشرة في واجهة الزبون.'
              : 'Manage store categories, shops, products, images, prices, and customer orders in real time.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-black">
          {isFirebaseEnabled && (
            cloudUserEmail ? (
              <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ سحابي دائم مُفعّل' : 'Cloud Sync Active'}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleLinkCloudSync}
                disabled={linkingCloud}
                className="px-3 py-1 bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>
                  {linkingCloud
                    ? (isAr ? 'جاري الربط...' : 'Linking...')
                    : (isAr ? 'تفعيل الحفظ السحابي الدائم (Google)' : 'Enable Cloud Sync')}
                </span>
              </button>
            )
          )}
          <span className="px-3 py-1 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl font-mono">
            {isAr ? `التصنيفات: ${categories.length}` : `Categories: ${categories.length}`}
          </span>
          <span className="px-3 py-1 bg-sky-50 border border-sky-200 text-sky-800 rounded-xl font-mono">
            {isAr ? `المحلات: ${shops.length}` : `Shops: ${shops.length}`}
          </span>
          <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-mono">
            {isAr ? `المنتجات: ${products.length}` : `Products: ${products.length}`}
          </span>
          <button
            type="button"
            onClick={() => { fetchCatalog(); fetchOrders(); }}
            className="p-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-slate-700 cursor-pointer"
            title={isAr ? 'تحديث البيانات' : 'Refresh'}
          >
            <RefreshCw className={`w-4 h-4 ${loadingCatalog ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { id: 'categories', icon: FolderTree, label: isAr ? `التصنيفات (${categories.length})` : `Categories (${categories.length})` },
          { id: 'shops', icon: Store, label: isAr ? `المحلات (${shops.length})` : `Shops (${shops.length})` },
          { id: 'products', icon: Package, label: isAr ? `المنتجات (${products.length})` : `Products (${products.length})` },
          { id: 'orders', icon: ShoppingBag, label: isAr ? `الطلبات (${storeOrders.length})` : `Orders (${storeOrders.length})` }
        ].map(tab => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id as any)}
              className={`px-3 py-2.5 rounded-2xl text-xs font-black flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                active
                  ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== 1. CATEGORIES TAB ==================== */}
      {activeSubTab === 'categories' && (
        <div className="space-y-6">
          <form onSubmit={handleAddCategory} className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-amber-500" />
              <span>{isAr ? 'إضافة تصنيف جديد للمتجر' : 'Add New Store Category'}</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600">{isAr ? 'اسم التصنيف بالعربية *' : 'Arabic Name *'}</label>
                <input
                  type="text"
                  required
                  value={catArName}
                  onChange={e => setCatArName(e.target.value)}
                  placeholder="مثال: المواد التموينية، الأدوات الصحية، المفروشات"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600">{isAr ? 'الاسم بالإنجليزية (اختياري)' : 'English Name'}</label>
                <input
                  type="text"
                  value={catEnName}
                  onChange={e => setCatEnName(e.target.value)}
                  placeholder="e.g. Groceries"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600">{isAr ? 'ترتيب العرض' : 'Sort Order'}</label>
                <input
                  type="number"
                  min="1"
                  value={catSortOrder}
                  onChange={e => setCatSortOrder(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600">{isAr ? 'وصف التصنيف' : 'Category Description'}</label>
              <input
                type="text"
                value={catArDesc}
                onChange={e => setCatArDesc(e.target.value)}
                placeholder={isAr ? 'وصف مختصر لما يشمله هذا التصنيف...' : 'Short description...'}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            {renderImagePicker(isAr ? 'صورة التصنيف (رابط أو رفع من الجهاز)' : 'Category Image', catImage, setCatImage, 'add-cat')}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingCat}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{savingCat ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'إضافة التصنيف' : 'Add Category')}</span>
              </button>
            </div>
          </form>

          {categories.length === 0 ? (
            <div className="py-10 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-xs font-bold text-slate-400">
              {isAr ? 'لا توجد تصنيفات مضافة حتى الآن.' : 'No categories found yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {categories.map(cat => {
                const shopCount = shops.filter(s => s.categoryId === cat.id).length;
                const prodCount = products.filter(p => p.categoryId === cat.id).length;
                return (
                  <div key={cat.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-3 hover:border-amber-400 transition-all">
                    <img
                      src={cat.image || DEFAULT_FALLBACK_IMAGE}
                      alt={cat.arName || cat.name}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-200 border border-slate-200"
                      onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="text-xs font-black text-slate-900 truncate">{isAr ? (cat.arName || cat.name) : cat.name}</div>
                      <div className="text-[10px] text-slate-500 font-bold line-clamp-1">{cat.arDescription || cat.description || '—'}</div>
                      <div className="flex items-center gap-2 text-[10px] font-black text-amber-700">
                        <span>{shopCount} {isAr ? 'محلات' : 'shops'}</span>
                        <span>•</span>
                        <span>{prodCount} {isAr ? 'منتج' : 'products'}</span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditCategory(cat)}
                        className="p-2 text-amber-600 hover:text-white hover:bg-amber-500 rounded-xl transition-all cursor-pointer"
                        title={isAr ? 'تعديل التصنيف' : 'Edit Category'}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        className="p-2 text-red-500 hover:text-white hover:bg-red-500 rounded-xl transition-all cursor-pointer"
                        title={isAr ? 'حذف التصنيف' : 'Delete Category'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 2. SHOPS TAB ==================== */}
      {activeSubTab === 'shops' && (
        <div className="space-y-6">
          <form onSubmit={handleAddShop} className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-amber-500" />
              <span>{isAr ? 'إضافة محل جديد داخل تصنيف' : 'Add New Shop under a Category'}</span>
            </h4>
            {categories.length === 0 ? (
              <p className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                {isAr ? 'يرجى إضافة تصنيف واحد على الأقل أولاً قبل إضافة المحلات.' : 'Please add at least one category before adding shops.'}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'التصنيف التابع له *' : 'Category *'}</label>
                    <select
                      value={shopCategoryId}
                      onChange={e => setShopCategoryId(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      {categories.map(c => (
                        <option key={c.id} value={c.id}>{isAr ? (c.arName || c.name) : c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'اسم المحل بالعربية *' : 'Shop Arabic Name *'}</label>
                    <input
                      type="text"
                      required
                      value={shopArName}
                      onChange={e => setShopArName(e.target.value)}
                      placeholder="مثال: سوبرماركت البركة"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'الاسم بالإنجليزية (اختياري)' : 'English Name'}</label>
                    <input
                      type="text"
                      value={shopEnName}
                      onChange={e => setShopEnName(e.target.value)}
                      placeholder="e.g. Al-Baraka Market"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'رقم هاتف المحل' : 'Shop Phone'}</label>
                    <input
                      type="text"
                      value={shopPhone}
                      onChange={e => setShopPhone(e.target.value)}
                      placeholder="+97259..."
                      dir="ltr"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'العنوان / الموقع' : 'Location'}</label>
                    <input
                      type="text"
                      value={shopLocation}
                      onChange={e => setShopLocation(e.target.value)}
                      placeholder={isAr ? 'مثال: وسط المدينة' : 'City center'}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => setShopIsOpen(!shopIsOpen)}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                        shopIsOpen ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-red-100 text-red-700 border-red-300'
                      }`}
                    >
                      {shopIsOpen ? (isAr ? 'الحالة: مفتوح الآن 🟢' : 'Status: Open 🟢') : (isAr ? 'الحالة: مغلق 🔴' : 'Status: Closed 🔴')}
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">{isAr ? 'وصف المحل' : 'Shop Description'}</label>
                  <input
                    type="text"
                    value={shopArDesc}
                    onChange={e => setShopArDesc(e.target.value)}
                    placeholder={isAr ? 'نبذة عن المحل ونوع البضائع...' : 'Brief description...'}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                {renderImagePicker(isAr ? 'صورة / شعار المحل' : 'Shop Image / Logo', shopImage, setShopImage, 'add-shop')}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingShop}
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{savingShop ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'إضافة المحل' : 'Add Shop')}</span>
                  </button>
                </div>
              </>
            )}
          </form>

          {/* Filter Shops by Category */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="text-xs font-black text-slate-800">{isAr ? 'المحلات المسجلة:' : 'Registered Shops:'}</h4>
            <select
              value={shopFilterCatId}
              onChange={e => setShopFilterCatId(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none cursor-pointer"
            >
              <option value="all">{isAr ? 'جميع التصنيفات' : 'All Categories'}</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{isAr ? (c.arName || c.name) : c.name}</option>
              ))}
            </select>
          </div>

          {filteredShops.length === 0 ? (
            <div className="py-10 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-xs font-bold text-slate-400">
              {isAr ? 'لا توجد محلات مطابقة حالياً.' : 'No shops found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredShops.map(shop => {
                const parentCat = categories.find(c => c.id === shop.categoryId);
                const prodCount = products.filter(p => p.shopId === shop.id).length;
                return (
                  <div key={shop.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-3 hover:border-amber-400 transition-all">
                    <img
                      src={shop.image || DEFAULT_FALLBACK_IMAGE}
                      alt={shop.arName || shop.name}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-200 border border-slate-200"
                      onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="text-xs font-black text-slate-900 truncate">{isAr ? (shop.arName || shop.name) : shop.name}</div>
                      <div className="text-[10px] font-bold text-amber-700 truncate">
                        {parentCat ? (isAr ? (parentCat.arName || parentCat.name) : parentCat.name) : '—'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 font-bold">
                        <span>{prodCount} {isAr ? 'منتج' : 'items'}</span>
                        <span>•</span>
                        <span className={shop.isOpen !== false ? 'text-emerald-600' : 'text-red-500'}>
                          {shop.isOpen !== false ? (isAr ? 'مفتوح' : 'Open') : (isAr ? 'مغلق' : 'Closed')}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditShop(shop)}
                        className="p-2 text-amber-600 hover:text-white hover:bg-amber-500 rounded-xl transition-all cursor-pointer"
                        title={isAr ? 'تعديل المحل' : 'Edit Shop'}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteShop(shop)}
                        className="p-2 text-red-500 hover:text-white hover:bg-red-500 rounded-xl transition-all cursor-pointer"
                        title={isAr ? 'حذف المحل' : 'Delete Shop'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. PRODUCTS TAB ==================== */}
      {activeSubTab === 'products' && (
        <div className="space-y-6">
          <form onSubmit={handleAddProduct} className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-amber-500" />
              <span>{isAr ? 'إضافة منتج جديد داخل محل' : 'Add New Product to a Shop'}</span>
            </h4>
            {shops.length === 0 ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-amber-800">
                  {isAr ? 'يجب إضافة محل واحد على الأقل أولاً قبل إضافة المنتجات.' : 'Please add at least one shop before adding products.'}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('shops')}
                  className="px-3 py-1.5 bg-amber-500 text-slate-950 font-black text-xs rounded-xl cursor-pointer"
                >
                  {isAr ? 'انتقال للمحلات' : 'Go to Shops'}
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'التصنيف *' : 'Category *'}</label>
                    <select
                      value={prodCategoryId}
                      onChange={e => setProdCategoryId(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      {categories.map(c => (
                        <option key={c.id} value={c.id}>{isAr ? (c.arName || c.name) : c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'المحل التابع له *' : 'Shop *'}</label>
                    <select
                      value={prodShopId}
                      onChange={e => setProdShopId(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      {shopsInSelectedProdCat.length === 0 ? (
                        <option value="">{isAr ? 'لا توجد محلات في هذا التصنيف' : 'No shops in this category'}</option>
                      ) : (
                        shopsInSelectedProdCat.map(s => (
                          <option key={s.id} value={s.id}>{isAr ? (s.arName || s.name) : s.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'السعر (₪) *' : 'Price (₪) *'}</label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.5"
                      value={prodPrice}
                      onChange={e => setProdPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'اسم المنتج بالعربية *' : 'Product Arabic Title *'}</label>
                    <input
                      type="text"
                      required
                      value={prodArTitle}
                      onChange={e => setProdArTitle(e.target.value)}
                      placeholder="مثال: زيت زيتون بكر 1 لتر"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">{isAr ? 'الاسم بالإنجليزية (اختياري)' : 'English Title'}</label>
                    <input
                      type="text"
                      value={prodEnTitle}
                      onChange={e => setProdEnTitle(e.target.value)}
                      placeholder="e.g. Virgin Olive Oil 1L"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => setProdInStock(!prodInStock)}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-black border cursor-pointer ${
                        prodInStock ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-red-100 text-red-700 border-red-300'
                      }`}
                    >
                      {prodInStock ? (isAr ? 'متوفر بالمخزن 🟢' : 'In Stock 🟢') : (isAr ? 'غير متوفر 🔴' : 'Out of Stock 🔴')}
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">{isAr ? 'وصف المنتج والتفاصيل' : 'Description'}</label>
                  <input
                    type="text"
                    value={prodArDesc}
                    onChange={e => setProdArDesc(e.target.value)}
                    placeholder={isAr ? 'تفاصيل الحجم، الجودة، الضمان...' : 'Details, warranty, specifications...'}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                {renderImagePicker(isAr ? 'صورة المنتج (رابط أو رفع من الجهاز)' : 'Product Image', prodImage, setProdImage, 'add-prod')}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProd || !prodShopId}
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{savingProd ? (isAr ? 'جاري الإضافة...' : 'Adding...') : (isAr ? 'إضافة المنتج للمحل 🛍️' : 'Add Product 🛍️')}</span>
                  </button>
                </div>
              </>
            )}
          </form>

          {/* Filters for Products */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productSearch}
                onChange={e => setProductSearch(e.target.value)}
                placeholder={isAr ? 'بحث باسم المنتج...' : 'Search product...'}
                className="w-full pr-9 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none"
              />
            </div>
            <select
              value={prodFilterCatId}
              onChange={e => {
                setProdFilterCatId(e.target.value);
                setProdFilterShopId('all');
              }}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none cursor-pointer"
            >
              <option value="all">{isAr ? 'كل التصنيفات' : 'All Categories'}</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{isAr ? (c.arName || c.name) : c.name}</option>
              ))}
            </select>
            <select
              value={prodFilterShopId}
              onChange={e => setProdFilterShopId(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none cursor-pointer"
            >
              <option value="all">{isAr ? 'كل المحلات' : 'All Shops'}</option>
              {shops
                .filter(s => prodFilterCatId === 'all' || s.categoryId === prodFilterCatId)
                .map(s => (
                  <option key={s.id} value={s.id}>{isAr ? (s.arName || s.name) : s.name}</option>
                ))}
            </select>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="py-10 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-xs font-bold text-slate-400">
              {isAr ? 'لا توجد منتجات مطابقة.' : 'No matching products.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredProducts.map(p => {
                const parentShop = shops.find(s => s.id === p.shopId);
                const parentCat = categories.find(c => c.id === (parentShop?.categoryId || p.categoryId));
                return (
                  <div key={p.id} className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-3 hover:border-amber-400 transition-all">
                    <img
                      src={p.image || DEFAULT_FALLBACK_IMAGE}
                      alt={p.arTitle || p.title}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-200 border border-slate-200"
                      onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="text-xs font-black text-slate-900 truncate">{isAr ? (p.arTitle || p.title) : p.title}</div>
                      <div className="text-xs font-black text-amber-600 font-mono">{p.price} ₪</div>
                      <div className="text-[10px] font-bold text-slate-500 truncate">
                        {parentCat ? (isAr ? (parentCat.arName || parentCat.name) : parentCat.name) : (p.arCategory || '—')} • {parentShop ? (isAr ? (parentShop.arName || parentShop.name) : parentShop.name) : '—'}
                      </div>
                      <div className={`text-[10px] font-black ${p.inStock !== false ? 'text-emerald-600' : 'text-red-500'}`}>
                        {p.inStock !== false ? (isAr ? 'متوفر 🟢' : 'In Stock') : (isAr ? 'غير متوفر 🔴' : 'Out of Stock')}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditProduct(p)}
                        className="p-2 text-amber-600 hover:text-white hover:bg-amber-500 rounded-xl transition-all cursor-pointer"
                        title={isAr ? 'تعديل المنتج' : 'Edit Product'}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p)}
                        className="p-2 text-red-500 hover:text-white hover:bg-red-500 rounded-xl transition-all cursor-pointer"
                        title={isAr ? 'حذف المنتج' : 'Delete Product'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 4. ORDERS TAB ==================== */}
      {activeSubTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={storeOrderSearch}
                onChange={e => setStoreOrderSearch(e.target.value)}
                placeholder={isAr ? 'بحث باسم المشتري، الهاتف، رقم الطلب، أو العنوان...' : 'Search buyer, phone, order ID, or address...'}
                className="w-full pr-9 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setDroneOrderOnlyFilter(!droneOrderOnlyFilter)}
                className={`px-3 py-2 rounded-xl font-black border cursor-pointer flex items-center gap-1 ${
                  droneOrderOnlyFilter ? 'bg-amber-500 text-slate-950 border-amber-500' : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <Plane className="w-3.5 h-3.5" />
                <span>{isAr ? 'درون' : 'Drone'}</span>
              </button>
              {[
                { id: 'all', label: isAr ? 'الكل' : 'All' },
                { id: 'pending', label: isAr ? 'قيد المراجعة' : 'Pending' },
                { id: 'processing', label: isAr ? 'تحضير' : 'Processing' },
                { id: 'shipped', label: isAr ? 'شُحن' : 'Shipped' },
                { id: 'delivered', label: isAr ? 'تم التسليم' : 'Delivered' },
                { id: 'cancelled', label: isAr ? 'ملغي' : 'Cancelled' }
              ].map(st => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStoreOrderStatusFilter(st.id)}
                  className={`px-3 py-2 rounded-xl font-extrabold cursor-pointer ${
                    storeOrderStatusFilter === st.id ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {filteredStoreOrders.length === 0 ? (
            <div className="py-10 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-xs font-bold text-slate-400">
              {isAr ? 'لا توجد طلبات متجر مسجلة حالياً.' : 'No store orders found.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredStoreOrders.map(ord => (
                <div key={ord.id} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-800 font-mono font-black text-xs rounded-lg">
                        #{ord.id}
                      </span>
                      <span className="text-[11px] text-slate-500 font-bold">
                        {ord.createdAtFormatted || new Date(ord.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={ord.status}
                        onChange={e => handleUpdateOrderStatus(ord.id, e.target.value as StoreOrderStatus)}
                        className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-extrabold outline-none cursor-pointer"
                      >
                        <option value="pending">{isAr ? 'قيد المراجعة' : 'Pending'}</option>
                        <option value="processing">{isAr ? 'جاري التحضير' : 'Processing'}</option>
                        <option value="shipped">{isAr ? 'تم الشحن' : 'Shipped'}</option>
                        <option value="delivered">{isAr ? 'تم التسليم' : 'Delivered'}</option>
                        <option value="cancelled">{isAr ? 'ملغي' : 'Cancelled'}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleDeleteStoreOrder(ord.id)}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-xl cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div><span className="text-slate-400 font-bold">{isAr ? 'العميل: ' : 'Customer: '}</span><span className="font-black">{ord.customerName}</span></div>
                    <div><span className="text-slate-400 font-bold">{isAr ? 'الهاتف: ' : 'Phone: '}</span><span className="font-mono font-bold">{ord.customerPhone}</span></div>
                    <div><span className="text-slate-400 font-bold">{isAr ? 'العنوان: ' : 'Address: '}</span><span className="font-bold">{ord.customerAddress}</span></div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {ord.items?.map((it, idx) => (
                        <span key={idx} className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-bold">
                          {it.arTitle || it.title} × {it.quantity} ({it.price * it.quantity} ₪)
                        </span>
                      ))}
                    </div>
                    <span className="font-mono font-black text-amber-700 text-sm">{ord.totalAmount} ₪</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== EDIT CATEGORY MODAL ==================== */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-500" />
                <span>{isAr ? 'تعديل التصنيف' : 'Edit Category'}</span>
              </h3>
              <button type="button" onClick={() => setEditingCategory(null)} className="p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCategoryEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'الاسم بالعربية *' : 'Arabic Name *'}</label>
                  <input type="text" required value={editCatArName} onChange={e => setEditCatArName(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'الاسم بالإنجليزية' : 'English Name'}</label>
                  <input type="text" value={editCatEnName} onChange={e => setEditCatEnName(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700">{isAr ? 'ترتيب العرض' : 'Sort Order'}</label>
                <input type="number" min="1" value={editCatSortOrder} onChange={e => setEditCatSortOrder(Number(e.target.value))} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700">{isAr ? 'الوصف' : 'Description'}</label>
                <textarea rows={2} value={editCatArDesc} onChange={e => setEditCatArDesc(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-amber-500 resize-none" />
              </div>
              {renderImagePicker(isAr ? 'صورة التصنيف' : 'Category Image', editCatImage, setEditCatImage, 'edit-cat')}
              <div className="flex gap-2 pt-2">
                <button type="submit" disabled={savingCat} className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                  <Check className="w-4 h-4" />
                  <span>{isAr ? 'حفظ التعديلات' : 'Save Changes'}</span>
                </button>
                <button type="button" onClick={() => setEditingCategory(null)} className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer">
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== EDIT SHOP MODAL ==================== */}
      {editingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-500" />
                <span>{isAr ? 'تعديل بيانات المحل' : 'Edit Shop'}</span>
              </h3>
              <button type="button" onClick={() => setEditingShop(null)} className="p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveShopEdit} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700">{isAr ? 'التصنيف *' : 'Category *'}</label>
                <select value={editShopCategoryId} onChange={e => setEditShopCategoryId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500">
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{isAr ? (c.arName || c.name) : c.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'اسم المحل بالعربية *' : 'Arabic Name *'}</label>
                  <input type="text" required value={editShopArName} onChange={e => setEditShopArName(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'الاسم بالإنجليزية' : 'English Name'}</label>
                  <input type="text" value={editShopEnName} onChange={e => setEditShopEnName(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700 flex items-center gap-1"><Phone className="w-3 h-3" /><span>{isAr ? 'الهاتف' : 'Phone'}</span></label>
                  <input type="text" dir="ltr" value={editShopPhone} onChange={e => setEditShopPhone(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700 flex items-center gap-1"><MapPin className="w-3 h-3" /><span>{isAr ? 'الموقع' : 'Location'}</span></label>
                  <input type="text" value={editShopLocation} onChange={e => setEditShopLocation(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700">{isAr ? 'الوصف' : 'Description'}</label>
                <textarea rows={2} value={editShopArDesc} onChange={e => setEditShopArDesc(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-amber-500 resize-none" />
              </div>
              {renderImagePicker(isAr ? 'صورة المحل' : 'Shop Image', editShopImage, setEditShopImage, 'edit-shop')}
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs font-bold">
                <span>{isAr ? 'حالة المحل:' : 'Shop Status:'}</span>
                <button
                  type="button"
                  onClick={() => setEditShopIsOpen(!editShopIsOpen)}
                  className={`px-4 py-1.5 rounded-full font-black text-xs cursor-pointer ${editShopIsOpen ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}
                >
                  {editShopIsOpen ? (isAr ? 'مفتوح 🟢' : 'Open 🟢') : (isAr ? 'مغلق 🔴' : 'Closed 🔴')}
                </button>
              </div>
              <div className="flex gap-2 pt-2">
                <button type="submit" disabled={savingShop} className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                  <Check className="w-4 h-4" />
                  <span>{isAr ? 'حفظ التعديلات' : 'Save Changes'}</span>
                </button>
                <button type="button" onClick={() => setEditingShop(null)} className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer">
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== EDIT PRODUCT MODAL ==================== */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-500" />
                <span>{isAr ? 'تعديل المنتج والسعر والصورة' : 'Edit Product, Price & Image'}</span>
              </h3>
              <button type="button" onClick={() => setEditingProduct(null)} className="p-1.5 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProductEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'التصنيف *' : 'Category *'}</label>
                  <select value={editProdCategoryId} onChange={e => setEditProdCategoryId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500">
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{isAr ? (c.arName || c.name) : c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'المحل *' : 'Shop *'}</label>
                  <select value={editProdShopId} onChange={e => setEditProdShopId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500">
                    {shopsInEditProdCat.map(s => (
                      <option key={s.id} value={s.id}>{isAr ? (s.arName || s.name) : s.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'اسم المنتج بالعربية *' : 'Arabic Title *'}</label>
                  <input type="text" required value={editProdArTitle} onChange={e => setEditProdArTitle(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">{isAr ? 'الاسم بالإنجليزية' : 'English Title'}</label>
                  <input type="text" value={editProdEnTitle} onChange={e => setEditProdEnTitle(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700">{isAr ? 'السعر (شيقل ₪) *' : 'Price (₪) *'}</label>
                <input type="number" required min="0" step="0.5" value={editProdPrice} onChange={e => setEditProdPrice(Number(e.target.value))} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700">{isAr ? 'الوصف والتفاصيل' : 'Description'}</label>
                <textarea rows={2} value={editProdArDesc} onChange={e => setEditProdArDesc(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-amber-500 resize-none" />
              </div>
              {renderImagePicker(isAr ? 'صورة المنتج' : 'Product Image', editProdImage, setEditProdImage, 'edit-prod')}
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs font-bold">
                <span>{isAr ? 'حالة التوفر بالمخزن:' : 'Stock Availability:'}</span>
                <button
                  type="button"
                  onClick={() => setEditProdInStock(!editProdInStock)}
                  className={`px-4 py-1.5 rounded-full font-black text-xs cursor-pointer ${editProdInStock ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}
                >
                  {editProdInStock ? (isAr ? 'متوفر 🟢' : 'In Stock 🟢') : (isAr ? 'غير متوفر 🔴' : 'Out of Stock 🔴')}
                </button>
              </div>
              <div className="flex gap-2 pt-2">
                <button type="submit" disabled={savingProd} className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                  <Check className="w-4 h-4" />
                  <span>{isAr ? 'حفظ التعديلات' : 'Save Changes'}</span>
                </button>
                <button type="button" onClick={() => setEditingProduct(null)} className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer">
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
