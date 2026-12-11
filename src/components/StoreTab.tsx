import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingBag,
  Search,
  Plus,
  Trash2,
  ShoppingCart,
  CheckCircle2,
  Phone,
  Mail,
  Package,
  X,
  ShieldCheck,
  Truck,
  ArrowRight,
  ArrowLeft,
  User,
  MapPin,
  CreditCard,
  FileText,
  Store,
  FolderTree,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { db, isFirebaseEnabled, collection, onSnapshot, doc, setDoc } from '../firebase';
import { Product, StoreCategory, StoreShop, StoreOrder, StoreOrderItem } from '../types';
import { getSessionHeaders, safeParseJson } from '../utils/authFetch';

interface StoreTabProps {
  lang: 'ar' | 'en' | 'he';
  t: any;
  userRole: 'client' | 'technician' | null;
  isAdminUnlocked: boolean;
  triggerToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onNavigateToAdmin?: () => void;
  phoneNumber?: string;
  clientName?: string;
  userEmail?: string;
  playServiceAlertSound?: (serviceType?: string) => void;
}

const DEFAULT_FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=800&q=80';

export const StoreTab: React.FC<StoreTabProps> = ({
  lang,
  isAdminUnlocked,
  triggerToast,
  onNavigateToAdmin,
  phoneNumber,
  clientName,
  userEmail,
  playServiceAlertSound
}) => {
  const isAr = lang === 'ar';
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [shops, setShops] = useState<StoreShop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Navigation Hierarchy State: Categories -> Shops -> Products
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  // Cart / Purchase State
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [selectedProductDetail, setSelectedProductDetail] = useState<Product | null>(null);

  // Checkout & Personal Info Modal State
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState<boolean>(false);
  const [custName, setCustName] = useState<string>(clientName || '');
  const [custPhone, setCustPhone] = useState<string>(phoneNumber || '');
  const [custEmail, setCustEmail] = useState<string>(userEmail || '');
  const [custAddress, setCustAddress] = useState<string>('');
  const [custPaymentMethod, setCustPaymentMethod] = useState<'cash' | 'card' | 'escrow'>('cash');
  const [custNotes, setCustNotes] = useState<string>('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [lastSubmittedOrder, setLastSubmittedOrder] = useState<StoreOrder | null>(null);
  const [orderSuccessModal, setOrderSuccessModal] = useState<boolean>(false);

  // Customer Orders History State
  const [isMyOrdersOpen, setIsMyOrdersOpen] = useState<boolean>(false);
  const [allOrders, setAllOrders] = useState<StoreOrder[]>([]);

  // Keep customer name, phone & email synced if updated
  useEffect(() => {
    if (clientName && !custName) setCustName(clientName);
    if (phoneNumber && !custPhone) setCustPhone(phoneNumber);
    if (userEmail && !custEmail) setCustEmail(userEmail);
  }, [clientName, phoneNumber, userEmail]);

  // Fetch real catalog (Categories -> Shops -> Products) from server database
  const fetchCatalog = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetch('/api/store/catalog', { cache: 'no-store' });
      const parsed = await safeParseJson<{
        success?: boolean;
        categories?: StoreCategory[];
        shops?: StoreShop[];
        products?: Product[];
      }>(res);
      if (parsed.ok && parsed.data) {
        const nextCats = Array.isArray(parsed.data.categories) ? parsed.data.categories : [];
        const nextShops = Array.isArray(parsed.data.shops) ? parsed.data.shops : [];
        const nextProds = Array.isArray(parsed.data.products) ? parsed.data.products : [];
        setCategories(nextCats);
        setShops(nextShops);
        setProducts(nextProds);

        // Guard against stale selection if admin deleted current category/shop
        setSelectedCategoryId(prev => (prev && !nextCats.some(c => c.id === prev) ? null : prev));
        setSelectedShopId(prev => (prev && !nextShops.some(s => s.id === prev) ? null : prev));
      }
    } catch (err) {
      console.error('Failed to fetch store catalog:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog(true);

    const handleStoreUpdated = () => fetchCatalog(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') fetchCatalog(false);
    };

    window.addEventListener('systro_store_updated', handleStoreUpdated);
    window.addEventListener('focus', handleStoreUpdated);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('systro_store_updated', handleStoreUpdated);
      window.removeEventListener('focus', handleStoreUpdated);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchCatalog]);

  // Fetch customer's orders from server + Firestore
  const fetchMyOrders = useCallback(async () => {
    try {
      let storedIds: string[] = [];
      try {
        storedIds = JSON.parse(localStorage.getItem('systro_user_orders') || '[]');
      } catch {}
      const idsParam = Array.isArray(storedIds) ? storedIds.slice(0, 50).join(',') : '';
      const res = await fetch(`/api/store/my-orders?ids=${encodeURIComponent(idsParam)}`, {
        headers: getSessionHeaders(),
        cache: 'no-store'
      });
      const parsed = await safeParseJson<{ success?: boolean; orders?: StoreOrder[] }>(res);
      if (parsed.ok && parsed.data && Array.isArray(parsed.data.orders)) {
        setAllOrders(prev => {
          const map = new Map<string, StoreOrder>();
          prev.forEach(o => map.set(o.id, o));
          parsed.data!.orders!.forEach(o => map.set(o.id, o));
          return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        });
      }
    } catch {
      // ignore network notice
    }
  }, []);

  useEffect(() => {
    fetchMyOrders();
  }, [fetchMyOrders]);

  useEffect(() => {
    if (!isFirebaseEnabled) return;
    const unsub = onSnapshot(collection(db, 'store_orders'), (snapshot: any) => {
      const ordersList: StoreOrder[] = [];
      snapshot.forEach((docSnap: any) => {
        ordersList.push({ id: docSnap.id, ...docSnap.data() } as StoreOrder);
      });
      setAllOrders(prev => {
        const map = new Map<string, StoreOrder>();
        prev.forEach(o => map.set(o.id, o));
        ordersList.forEach(o => map.set(o.id, o));
        return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });
    });
    return () => unsub();
  }, []);

  const selectedCategory = categories.find(c => c.id === selectedCategoryId) || null;
  const selectedShop = shops.find(s => s.id === selectedShopId) || null;

  const shopsInCategory = selectedCategoryId
    ? shops.filter(s => s.categoryId === selectedCategoryId)
    : [];

  const productsInShop = selectedShopId
    ? products.filter(p => p.shopId === selectedShopId)
    : [];

  const queryLower = searchQuery.trim().toLowerCase();
  const isGlobalSearch = !selectedCategoryId && !selectedShopId && queryLower.length > 0;

  const matchingCategoriesGlobal = isGlobalSearch
    ? categories.filter(c =>
        (c.arName || '').toLowerCase().includes(queryLower) ||
        (c.name || '').toLowerCase().includes(queryLower) ||
        (c.arDescription || '').toLowerCase().includes(queryLower)
      )
    : categories;

  const matchingShopsGlobal = isGlobalSearch
    ? shops.filter(s =>
        (s.arName || '').toLowerCase().includes(queryLower) ||
        (s.name || '').toLowerCase().includes(queryLower) ||
        (s.arDescription || '').toLowerCase().includes(queryLower) ||
        (s.location || '').toLowerCase().includes(queryLower)
      )
    : [];

  const matchingProductsGlobal = isGlobalSearch
    ? products.filter(p =>
        (p.arTitle || '').toLowerCase().includes(queryLower) ||
        (p.title || '').toLowerCase().includes(queryLower) ||
        (p.arDescription || '').toLowerCase().includes(queryLower)
      )
    : [];

  const filteredShopsInCategory = shopsInCategory.filter(s => {
    if (!queryLower) return true;
    return (
      (s.arName || '').toLowerCase().includes(queryLower) ||
      (s.name || '').toLowerCase().includes(queryLower) ||
      (s.arDescription || '').toLowerCase().includes(queryLower)
    );
  });

  const filteredProductsInShop = productsInShop.filter(p => {
    if (!queryLower) return true;
    return (
      (p.arTitle || '').toLowerCase().includes(queryLower) ||
      (p.title || '').toLowerCase().includes(queryLower) ||
      (p.arDescription || '').toLowerCase().includes(queryLower)
    );
  });

  // Cart operations
  const addToCart = (product: Product, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (product.inStock === false) {
      triggerToast(isAr ? 'هذا المنتج غير متوفر حالياً بالمخزن.' : 'This product is currently out of stock.', 'warning');
      return;
    }
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    triggerToast(
      isAr ? `تمت إضافة "${product.arTitle || product.title}" إلى السلة 🛒` : `Added "${product.title}" to cart 🛒`,
      'success'
    );
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev =>
      prev.map(item => {
        if (item.product.id === productId) {
          const newQty = item.quantity + delta;
          return newQty > 0 ? { ...item, quantity: newQty } : item;
        }
        return item;
      })
    );
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const cartItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // Submit complete order with customer personal details
  const handleConfirmOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (!custName.trim() || !custPhone.trim() || !custAddress.trim()) {
      triggerToast(
        isAr ? 'يرجى إدخال اسمك، رقم الهاتف، وعنوان التوصيل كاملاً!' : 'Please fill in name, phone, and delivery address!',
        'warning'
      );
      return;
    }

    setIsSubmittingOrder(true);
    try {
      const orderId = `ORD-${Date.now().toString().slice(-6)}`;
      const orderItems: StoreOrderItem[] = cart.map(item => ({
        id: item.product.id,
        title: item.product.title,
        arTitle: item.product.arTitle || item.product.title,
        price: item.product.price,
        quantity: item.quantity,
        image: item.product.image
      }));

      const resolvedEmail = custEmail.trim() || userEmail || '';

      const newOrder: StoreOrder = {
        id: orderId,
        customerName: custName.trim(),
        customerPhone: custPhone.trim(),
        customerEmail: resolvedEmail,
        userEmail: resolvedEmail,
        customerAddress: custAddress.trim(),
        paymentMethod: custPaymentMethod,
        notes: custNotes.trim(),
        items: orderItems,
        totalAmount: cartTotal,
        status: 'pending',
        createdAt: Date.now(),
        createdAtFormatted: new Date().toLocaleString(isAr ? 'ar-EG' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })
      };

      // Save order to Server database
      await fetch('/api/store/orders', {
        method: 'POST',
        headers: getSessionHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newOrder)
      });

      // Mirror order to Firestore when configured
      if (isFirebaseEnabled) {
        try {
          await setDoc(doc(db, 'store_orders', orderId), newOrder);
        } catch {}
      }

      try {
        const storedIds = JSON.parse(localStorage.getItem('systro_user_orders') || '[]');
        localStorage.setItem('systro_user_orders', JSON.stringify([orderId, ...storedIds]));
      } catch {}

      setLastSubmittedOrder(newOrder);
      setAllOrders(prev => [newOrder, ...prev.filter(o => o.id !== newOrder.id)]);

      const itemsListText = cart
        .map(item => `• ${item.product.arTitle || item.product.title} (${isAr ? 'الكمية' : 'Qty'}: ${item.quantity}) - ${item.product.price * item.quantity} ₪`)
        .join('\n');

      const paymentLabel =
        custPaymentMethod === 'cash'
          ? (isAr ? 'نقداً عند الاستلام 💵' : 'Cash on Delivery 💵')
          : custPaymentMethod === 'card'
          ? (isAr ? 'بطاقة ائتمان / فيزا 💳' : 'Credit Card 💳')
          : (isAr ? 'محفظة الأمان المالي Escrow Vault 🔒' : 'Escrow Vault 🔒');

      const orderText = isAr
        ? `🛒 *طلب جديد من متجر سيسترو (رقم الطلب: #${orderId})*\n\n👤 *تفاصيل المشتري الشخصية:*\nالاسم: ${custName}\nرقم الهاتف: ${custPhone}\nالبريد الإلكتروني: ${resolvedEmail || 'غير محدد'}\nالعنوان والمدينة: ${custAddress}\nطريقة الدفع: ${paymentLabel}\n${custNotes ? `ملاحظات: ${custNotes}\n` : ''}\n📦 *تفاصيل المنتجات المطلوبة:*\n${itemsListText}\n\n💰 *إجمالي المبلغ:* ${cartTotal} ₪\n\nيرجى تأكيد الطلب وبدء الشحن والتوصيل!`
        : `🛒 *New Order from Systro Store (#${orderId})*\n\n👤 *Customer Details:*\nName: ${custName}\nPhone: ${custPhone}\nEmail: ${resolvedEmail || 'N/A'}\nAddress: ${custAddress}\nPayment: ${paymentLabel}\n${custNotes ? `Notes: ${custNotes}\n` : ''}\n📦 *Items:*\n${itemsListText}\n\n💰 *Total:* ${cartTotal} ₪`;

      const encoded = encodeURIComponent(orderText);
      window.open(`https://wa.me/972599999999?text=${encoded}`, '_blank');

      setCart([]);
      setIsCartOpen(false);
      setIsCheckoutModalOpen(false);
      setOrderSuccessModal(true);

      try {
        playServiceAlertSound?.('store');
      } catch {}

      triggerToast(
        isAr ? 'تم تسجيل الطلب وحفظ البيانات بنجاح وهو قيد المراجعة الآن! 📦' : 'Order saved & sent for processing! 📦',
        'success'
      );
    } catch (err) {
      console.error('Order submission error:', err);
      triggerToast(isAr ? 'حدث خطأ أثناء حفظ الطلب!' : 'Failed to place order!', 'error');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'processing':
        return {
          label: isAr ? 'جاري التحضير والشحن 🔵' : 'Processing 🔵',
          bg: 'bg-blue-500/10 text-blue-600 border-blue-500/30'
        };
      case 'shipped':
        return {
          label: isAr ? 'تم الشحن للتوصيل 🚚' : 'Out for Delivery 🚚',
          bg: 'bg-amber-500/10 text-amber-600 border-amber-500/30'
        };
      case 'delivered':
        return {
          label: isAr ? 'تم التسليم بنجاح 🟢' : 'Delivered 🟢',
          bg: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
        };
      case 'cancelled':
        return {
          label: isAr ? 'ملغي 🔴' : 'Cancelled 🔴',
          bg: 'bg-red-500/10 text-red-600 border-red-500/30'
        };
      default:
        return {
          label: isAr ? 'قيد المراجعة والتدقيق 🟡' : 'Pending 🟡',
          bg: 'bg-amber-500/10 text-amber-600 border-amber-500/30'
        };
    }
  };

  const openShopDirect = (shop: StoreShop) => {
    setSelectedCategoryId(shop.categoryId);
    setSelectedShopId(shop.id);
    setSearchQuery('');
  };

  const handleGoBack = () => {
    if (selectedShopId) {
      setSelectedShopId(null);
      setSearchQuery('');
    } else if (selectedCategoryId) {
      setSelectedCategoryId(null);
      setSearchQuery('');
    }
  };

  const renderProductCard = (product: Product) => {
    const title = isAr ? (product.arTitle || product.title) : product.title;
    const desc = isAr ? (product.arDescription || product.description) : (product.description || product.arDescription);
    const parentShop = shops.find(s => s.id === product.shopId);

    return (
      <div
        key={product.id}
        onClick={() => setSelectedProductDetail(product)}
        className="bg-white rounded-3xl border border-slate-200 hover:border-amber-400/80 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col overflow-hidden group cursor-pointer relative"
      >
        <div className="relative w-full h-52 bg-slate-100 overflow-hidden">
          <img
            src={product.image || DEFAULT_FALLBACK_IMAGE}
            alt={title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            loading="lazy"
            onError={e => {
              (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE;
            }}
          />

          {parentShop && (
            <span className="absolute top-3 right-3 rtl:right-3 ltr:left-3 px-3 py-1 bg-white/95 backdrop-blur-md text-slate-800 text-[10px] font-black rounded-full border border-slate-200 shadow-xs">
              {isAr ? (parentShop.arName || parentShop.name) : parentShop.name}
            </span>
          )}

          <span
            className={`absolute bottom-3 left-3 rtl:left-3 ltr:right-3 px-2.5 py-1 rounded-full text-[10px] font-bold backdrop-blur-md ${
              product.inStock !== false ? 'bg-emerald-500/90 text-white' : 'bg-red-500/90 text-white'
            }`}
          >
            {product.inStock !== false ? (isAr ? 'متوفر 🟢' : 'In Stock 🟢') : (isAr ? 'غير متوفر 🔴' : 'Out of Stock 🔴')}
          </span>
        </div>

        <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
          <div className="space-y-2 text-right rtl:text-right ltr:text-left">
            <h3 className="font-black text-slate-900 text-base leading-snug group-hover:text-amber-600 transition-colors line-clamp-2">
              {title}
            </h3>
            {desc && (
              <p className="text-xs text-slate-500 font-medium line-clamp-2 leading-relaxed">
                {desc}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <div className="flex flex-col text-right rtl:text-right ltr:text-left">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                {isAr ? 'السعر' : 'Price'}
              </span>
              <span className="text-xl font-black text-slate-950 font-mono">
                {product.price} <span className="text-xs text-amber-600 font-extrabold">₪</span>
              </span>
            </div>

            <button
              onClick={e => addToCart(product, e)}
              disabled={product.inStock === false}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 text-slate-950 text-xs font-black rounded-xl shadow-md shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'إضافة للسلة' : 'Add to Cart'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in space-y-6 pb-24">
      {/* Top Banner Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-orange-500/15 via-amber-500/20 to-orange-500/15 border-2 border-amber-400/60 shadow-xl p-6 sm:p-8 text-slate-950">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 bg-amber-400/20 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl text-right rtl:text-right ltr:text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-900 text-xs font-black tracking-wide select-none shadow-sm">
              <ShoppingBag className="w-4 h-4 text-amber-700" />
              <span>{isAr ? 'متجر سيسترو الشامل — التصنيفات والمحلات' : 'Systro Marketplace — Categories & Shops'}</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-950 leading-tight">
              {isAr ? 'تسوق حسب التصنيف والمحل بكل سهولة 🛍️' : 'Browse Categories, Shops & Products 🛍️'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-800 font-extrabold leading-relaxed">
              {isAr
                ? 'اختر التصنيف المناسب (المواد التموينية، الأدوات الصحية، المفروشات، وغيرها)، ثم استعرض المحلات المعتمدة ومنتجاتها بالصور والأسعار.'
                : 'Choose a category, browse verified local shops inside it, and order products directly.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={() => setIsCartOpen(true)}
              className="relative px-5 py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-2xl shadow-xl shadow-amber-500/20 transition-all flex items-center gap-2.5 text-xs sm:text-sm cursor-pointer hover:scale-105 active:scale-95 border border-amber-600/30"
            >
              <ShoppingCart className="w-5 h-5 text-slate-950" />
              <span className="text-slate-950">{isAr ? 'سلة المشتريات' : 'Shopping Cart'}</span>
              {cartItemCount > 0 && (
                <span className="w-6 h-6 bg-white text-amber-800 border border-amber-300 rounded-full text-xs font-black flex items-center justify-center animate-pulse">
                  {cartItemCount}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                fetchMyOrders();
                setIsMyOrdersOpen(true);
              }}
              className="px-4 py-3.5 bg-white hover:bg-slate-50 text-slate-950 border-2 border-slate-300 rounded-2xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer shadow-md"
            >
              <Package className="w-4 h-4 text-amber-600" />
              <span className="text-slate-950">{isAr ? 'طلباتي 📦' : 'My Orders 📦'}</span>
              {allOrders.length > 0 && (
                <span className="px-2 py-0.5 bg-amber-500/20 text-amber-900 rounded-full text-[10px] font-mono font-black">
                  {allOrders.length}
                </span>
              )}
            </button>

            {isAdminUnlocked && onNavigateToAdmin && (
              <button
                onClick={onNavigateToAdmin}
                className="px-4 py-3.5 bg-white hover:bg-slate-50 text-slate-950 border-2 border-amber-500/40 rounded-2xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer shadow-md"
              >
                <Plus className="w-4 h-4 text-amber-600" />
                <span className="text-slate-950">{isAr ? 'إدارة المتجر ⚙️' : 'Manage Store ⚙️'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-amber-900/15 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-black text-slate-900">
          <div className="flex items-center gap-2">
            <FolderTree className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{isAr ? `${categories.length} تصنيفات متاحة` : `${categories.length} Categories`}</span>
          </div>
          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{isAr ? `${shops.length} محلات معتمدة` : `${shops.length} Verified Shops`}</span>
          </div>
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{isAr ? 'توصيل سريع للعنوان' : 'Fast Door Delivery'}</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{isAr ? 'أسعار محدثة ومضمونة' : 'Verified Live Prices'}</span>
          </div>
        </div>
      </div>

      {/* Breadcrumbs & Contextual Search Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
        {/* Breadcrumb Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-black">
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId(null);
                setSelectedShopId(null);
                setSearchQuery('');
              }}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                !selectedCategoryId
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              <span>{isAr ? 'التصنيفات' : 'Categories'}</span>
            </button>

            {selectedCategory && (
              <>
                {isAr ? <ChevronLeft className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedShopId(null);
                    setSearchQuery('');
                  }}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                    !selectedShopId
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{isAr ? (selectedCategory.arName || selectedCategory.name) : selectedCategory.name}</span>
                </button>
              </>
            )}

            {selectedShop && (
              <>
                {isAr ? <ChevronLeft className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                <span className="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 shadow-sm flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  <span>{isAr ? (selectedShop.arName || selectedShop.name) : selectedShop.name}</span>
                </span>
              </>
            )}
          </div>

          {(selectedCategoryId || selectedShopId) && (
            <button
              type="button"
              onClick={handleGoBack}
              className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              <span>{isAr ? 'رجوع' : 'Back'}</span>
            </button>
          )}
        </div>

        {/* Search Input */}
        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 rtl:right-3.5 ltr:left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={
              selectedShop
                ? (isAr ? `ابحث في منتجات ${selectedShop.arName || selectedShop.name}...` : `Search inside ${selectedShop.name}...`)
                : selectedCategory
                ? (isAr ? `ابحث عن محل داخل ${selectedCategory.arName || selectedCategory.name}...` : `Search shops in ${selectedCategory.name}...`)
                : (isAr ? 'ابحث عن تصنيف، محل، أو منتج...' : 'Search categories, shops, or products...')
            }
            className="w-full pr-10 rtl:pr-10 ltr:pl-10 pl-10 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute left-3 rtl:left-3 ltr:right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="bg-white rounded-3xl p-4 border border-slate-200 space-y-4 animate-pulse">
              <div className="w-full h-48 bg-slate-200 rounded-2xl"></div>
              <div className="h-4 bg-slate-200 rounded w-3/4"></div>
              <div className="h-3 bg-slate-100 rounded w-full"></div>
            </div>
          ))}
        </div>
      ) : isGlobalSearch ? (
        /* ==================== GLOBAL SEARCH RESULTS ==================== */
        <div className="space-y-8">
          {matchingCategoriesGlobal.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-black text-slate-800 flex items-center gap-2">
                <FolderTree className="w-4 h-4 text-amber-500" />
                <span>{isAr ? `تصنيفات مطابقة (${matchingCategoriesGlobal.length})` : `Matching Categories (${matchingCategoriesGlobal.length})`}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {matchingCategoriesGlobal.map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      setSearchQuery('');
                    }}
                    className="p-3 bg-white border border-slate-200 hover:border-amber-400 rounded-2xl flex items-center gap-3 text-right rtl:text-right ltr:text-left shadow-sm cursor-pointer"
                  >
                    <img src={cat.image || DEFAULT_FALLBACK_IMAGE} alt={cat.arName || cat.name} className="w-12 h-12 rounded-xl object-cover shrink-0 bg-slate-100" />
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-900 truncate">{isAr ? (cat.arName || cat.name) : cat.name}</div>
                      <div className="text-[10px] font-bold text-amber-600">{shops.filter(s => s.categoryId === cat.id).length} {isAr ? 'محلات' : 'shops'}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingShopsGlobal.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-black text-slate-800 flex items-center gap-2">
                <Store className="w-4 h-4 text-amber-500" />
                <span>{isAr ? `محلات مطابقة (${matchingShopsGlobal.length})` : `Matching Shops (${matchingShopsGlobal.length})`}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {matchingShopsGlobal.map(shop => (
                  <button
                    key={shop.id}
                    type="button"
                    onClick={() => openShopDirect(shop)}
                    className="p-4 bg-white border border-slate-200 hover:border-amber-400 rounded-2xl flex items-center gap-3 text-right rtl:text-right ltr:text-left shadow-sm cursor-pointer"
                  >
                    <img src={shop.image || DEFAULT_FALLBACK_IMAGE} alt={shop.arName || shop.name} className="w-14 h-14 rounded-xl object-cover shrink-0 bg-slate-100" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-black text-slate-900 truncate">{isAr ? (shop.arName || shop.name) : shop.name}</div>
                      <div className="text-[10px] font-bold text-slate-500 truncate">{shop.location || shop.arDescription}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingProductsGlobal.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-black text-slate-800 flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-500" />
                <span>{isAr ? `منتجات مطابقة (${matchingProductsGlobal.length})` : `Matching Products (${matchingProductsGlobal.length})`}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {matchingProductsGlobal.map(renderProductCard)}
              </div>
            </div>
          )}

          {matchingCategoriesGlobal.length === 0 && matchingShopsGlobal.length === 0 && matchingProductsGlobal.length === 0 && (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
              <Package className="w-12 h-12 text-slate-300 mx-auto" />
              <p className="text-sm font-black text-slate-700">{isAr ? 'لا توجد نتائج مطابقة لبحثك' : 'No matching results found'}</p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-4 py-2 bg-amber-500 text-slate-950 font-black text-xs rounded-xl cursor-pointer"
              >
                {isAr ? 'إعادة عرض التصنيفات' : 'Show All Categories'}
              </button>
            </div>
          )}
        </div>
      ) : !selectedCategoryId ? (
        /* ==================== LEVEL 1: CATEGORIES GRID ==================== */
        categories.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
            <FolderTree className="w-12 h-12 text-slate-300 mx-auto" />
            <h3 className="text-base font-black text-slate-800">{isAr ? 'لا توجد تصنيفات متاحة حالياً' : 'No categories available yet'}</h3>
            <p className="text-xs text-slate-500 font-semibold">
              {isAr ? 'يمكن للمسؤول إضافة التصنيفات والمحلات والمنتجات من لوحة الإدارة.' : 'Admin can add categories, shops, and products from the Admin Panel.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {categories.map(cat => {
              const title = isAr ? (cat.arName || cat.name) : cat.name;
              const desc = isAr ? (cat.arDescription || cat.description) : (cat.description || cat.arDescription);
              const shopCount = shops.filter(s => s.categoryId === cat.id).length;
              const prodCount = products.filter(p => p.categoryId === cat.id).length;

              return (
                <div
                  key={cat.id}
                  onClick={() => {
                    setSelectedCategoryId(cat.id);
                    setSelectedShopId(null);
                    setSearchQuery('');
                  }}
                  className="bg-white rounded-3xl border border-slate-200 hover:border-amber-400 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden group cursor-pointer flex flex-col"
                >
                  <div className="relative h-52 bg-slate-100 overflow-hidden">
                    <img
                      src={cat.image || DEFAULT_FALLBACK_IMAGE}
                      alt={title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                      onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/60 via-transparent to-transparent"></div>
                    <div className="absolute bottom-3 right-3 rtl:right-3 ltr:left-3 flex items-center gap-2">
                      <span className="px-3 py-1 bg-white/95 text-slate-900 rounded-full text-[11px] font-black shadow-sm">
                        {shopCount} {isAr ? 'محلات' : 'Shops'}
                      </span>
                      <span className="px-3 py-1 bg-amber-500 text-slate-950 rounded-full text-[11px] font-black shadow-sm">
                        {prodCount} {isAr ? 'منتج' : 'Items'}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4 text-right rtl:text-right ltr:text-left">
                    <div className="space-y-1.5">
                      <h2 className="text-lg font-black text-slate-900 group-hover:text-amber-600 transition-colors">{title}</h2>
                      {desc && <p className="text-xs text-slate-500 font-medium line-clamp-2 leading-relaxed">{desc}</p>}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-black text-amber-700">
                      <span>{isAr ? 'عرض المحلات داخل التصنيف' : 'Browse Shops'}</span>
                      {isAr ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : !selectedShopId ? (
        /* ==================== LEVEL 2: SHOPS INSIDE SELECTED CATEGORY ==================== */
        <div className="space-y-5">
          {selectedCategory && (
            <div className="p-5 bg-white border border-slate-200 rounded-3xl flex flex-col sm:flex-row items-center gap-4 shadow-sm text-right rtl:text-right ltr:text-left">
              <img
                src={selectedCategory.image || DEFAULT_FALLBACK_IMAGE}
                alt={selectedCategory.arName || selectedCategory.name}
                className="w-20 h-20 rounded-2xl object-cover shrink-0 border border-slate-200"
                onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
              />
              <div className="flex-1 space-y-1">
                <h2 className="text-xl font-black text-slate-900">
                  {isAr ? (selectedCategory.arName || selectedCategory.name) : selectedCategory.name}
                </h2>
                <p className="text-xs text-slate-500 font-semibold">
                  {isAr
                    ? (selectedCategory.arDescription || `اختر المحل المناسب لعرض منتجاته المتوفرة (${filteredShopsInCategory.length} محل).`)
                    : (selectedCategory.description || `Select a shop to view its products (${filteredShopsInCategory.length} shops).`)}
                </p>
              </div>
            </div>
          )}

          {filteredShopsInCategory.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
              <Store className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-black text-slate-800">{isAr ? 'لا توجد محلات في هذا التصنيف حالياً' : 'No shops in this category yet'}</h3>
              <button
                type="button"
                onClick={handleGoBack}
                className="px-5 py-2.5 bg-amber-500 text-slate-950 font-black text-xs rounded-xl cursor-pointer"
              >
                {isAr ? 'العودة إلى التصنيفات' : 'Back to Categories'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredShopsInCategory.map(shop => {
                const name = isAr ? (shop.arName || shop.name) : shop.name;
                const desc = isAr ? (shop.arDescription || shop.description) : (shop.description || shop.arDescription);
                const prodCount = products.filter(p => p.shopId === shop.id).length;

                return (
                  <div
                    key={shop.id}
                    onClick={() => {
                      setSelectedShopId(shop.id);
                      setSearchQuery('');
                    }}
                    className="bg-white rounded-3xl border border-slate-200 hover:border-amber-400 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden group cursor-pointer flex flex-col"
                  >
                    <div className="relative h-48 bg-slate-100 overflow-hidden">
                      <img
                        src={shop.image || DEFAULT_FALLBACK_IMAGE}
                        alt={name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                        onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
                      />
                      <span
                        className={`absolute top-3 right-3 rtl:right-3 ltr:left-3 px-2.5 py-1 rounded-full text-[10px] font-black shadow-sm ${
                          shop.isOpen !== false ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'
                        }`}
                      >
                        {shop.isOpen !== false ? (isAr ? 'مفتوح الآن 🟢' : 'Open 🟢') : (isAr ? 'مغلق 🔴' : 'Closed 🔴')}
                      </span>
                      <span className="absolute bottom-3 left-3 rtl:left-3 ltr:right-3 px-3 py-1 bg-white/95 text-slate-900 rounded-full text-[11px] font-black shadow-sm">
                        {prodCount} {isAr ? 'منتج' : 'Products'}
                      </span>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4 text-right rtl:text-right ltr:text-left">
                      <div className="space-y-2">
                        <h3 className="text-base font-black text-slate-900 group-hover:text-amber-600 transition-colors">{name}</h3>
                        {desc && <p className="text-xs text-slate-500 font-medium line-clamp-2 leading-relaxed">{desc}</p>}
                        {(shop.location || shop.phone) && (
                          <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 font-bold pt-1">
                            {shop.location && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>{shop.location}</span>
                              </span>
                            )}
                            {shop.phone && (
                              <span className="flex items-center gap-1 font-mono" dir="ltr">
                                <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{shop.phone}</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-black text-amber-700">
                        <span>{isAr ? 'دخول المحل وعرض المنتجات' : 'Open Shop & View Products'}</span>
                        {isAr ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ==================== LEVEL 3: PRODUCTS INSIDE SELECTED SHOP ==================== */
        <div className="space-y-6">
          {selectedShop && (
            <div className="p-5 bg-white border border-slate-200 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm text-right rtl:text-right ltr:text-left">
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <img
                  src={selectedShop.image || DEFAULT_FALLBACK_IMAGE}
                  alt={selectedShop.arName || selectedShop.name}
                  className="w-20 h-20 rounded-2xl object-cover shrink-0 border border-slate-200"
                  onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
                />
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-start">
                    <h2 className="text-xl font-black text-slate-900">
                      {isAr ? (selectedShop.arName || selectedShop.name) : selectedShop.name}
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                        selectedShop.isOpen !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {selectedShop.isOpen !== false ? (isAr ? 'مفتوح' : 'Open') : (isAr ? 'مغلق' : 'Closed')}
                    </span>
                  </div>
                  {(selectedShop.arDescription || selectedShop.description) && (
                    <p className="text-xs text-slate-500 font-semibold">
                      {isAr ? (selectedShop.arDescription || selectedShop.description) : (selectedShop.description || selectedShop.arDescription)}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold text-slate-600">
                    {selectedShop.location && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-amber-600" />
                        <span>{selectedShop.location}</span>
                      </span>
                    )}
                    {selectedShop.phone && (
                      <span className="flex items-center gap-1 font-mono" dir="ltr">
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{selectedShop.phone}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <span className="px-4 py-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs font-black shrink-0">
                {filteredProductsInShop.length} {isAr ? 'منتج متاح' : 'Products'}
              </span>
            </div>
          )}

          {filteredProductsInShop.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
              <Package className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-black text-slate-800">{isAr ? 'لا توجد منتجات في هذا المحل حالياً' : 'No products in this shop yet'}</h3>
              <button
                type="button"
                onClick={handleGoBack}
                className="px-5 py-2.5 bg-amber-500 text-slate-950 font-black text-xs rounded-xl cursor-pointer"
              >
                {isAr ? 'العودة للمحلات' : 'Back to Shops'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProductsInShop.map(renderProductCard)}
            </div>
          )}
        </div>
      )}

      {/* Product Details Modal */}
      {selectedProductDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 animate-scale-up text-right rtl:text-right ltr:text-left">
            <div className="relative h-64 bg-slate-100">
              <img
                src={selectedProductDetail.image || DEFAULT_FALLBACK_IMAGE}
                alt={selectedProductDetail.title}
                className="w-full h-full object-cover"
                onError={e => { (e.target as HTMLImageElement).src = DEFAULT_FALLBACK_IMAGE; }}
              />
              <button
                onClick={() => setSelectedProductDetail(null)}
                className="absolute top-4 right-4 rtl:right-4 ltr:left-4 p-2 bg-white/90 hover:bg-white text-slate-800 rounded-full border border-slate-200 shadow-sm transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <h2 className="text-lg font-black text-slate-900 leading-tight">
                  {isAr ? (selectedProductDetail.arTitle || selectedProductDetail.title) : selectedProductDetail.title}
                </h2>
                <div className="text-xl font-black text-amber-600 font-mono shrink-0">
                  {selectedProductDetail.price} ₪
                </div>
              </div>

              {(selectedProductDetail.arDescription || selectedProductDetail.description) && (
                <p className="text-xs text-slate-600 font-medium leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  {isAr ? (selectedProductDetail.arDescription || selectedProductDetail.description) : (selectedProductDetail.description || selectedProductDetail.arDescription)}
                </p>
              )}

              <div className="pt-2 flex items-center justify-between text-xs font-bold text-slate-500">
                <span>
                  {isAr ? 'التصنيف:' : 'Category:'}{' '}
                  {isAr ? (selectedProductDetail.arCategory || selectedProductDetail.category || '—') : (selectedProductDetail.category || '—')}
                </span>
                <span className={selectedProductDetail.inStock !== false ? 'text-emerald-600' : 'text-red-500'}>
                  {selectedProductDetail.inStock !== false
                    ? (isAr ? 'متوفر للتوصيل الفوري' : 'Available for Delivery')
                    : (isAr ? 'غير متوفر حالياً' : 'Out of Stock')}
                </span>
              </div>

              <div className="pt-4 flex gap-3">
                <button
                  disabled={selectedProductDetail.inStock === false}
                  onClick={() => {
                    addToCart(selectedProductDetail);
                    setSelectedProductDetail(null);
                    setIsCartOpen(true);
                  }}
                  className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>{isAr ? 'شراء الآن وإضافة للسلة' : 'Buy Now & Add to Cart'}</span>
                </button>
                <button
                  onClick={() => setSelectedProductDetail(null)}
                  className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cart Drawer Modal */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col justify-between p-6 space-y-6 text-right rtl:text-right ltr:text-left overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-amber-500" />
                <h2 className="text-base font-black text-slate-900">
                  {isAr ? 'سلة المشتريات' : 'Shopping Cart'}
                </h2>
              </div>
              <button
                onClick={() => setIsCartOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4">
              {cart.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <ShoppingCart className="w-12 h-12 text-slate-300 mx-auto" />
                  <p className="text-xs font-bold text-slate-400">
                    {isAr ? 'سلة المشتريات فارغة حالياً' : 'Your shopping cart is empty'}
                  </p>
                </div>
              ) : (
                cart.map(({ product, quantity }) => (
                  <div
                    key={product.id}
                    className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center gap-3"
                  >
                    <img
                      src={product.image || DEFAULT_FALLBACK_IMAGE}
                      alt={product.title}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-slate-200"
                    />
                    <div className="flex-1 space-y-1">
                      <h4 className="text-xs font-black text-slate-900 line-clamp-1">
                        {isAr ? (product.arTitle || product.title) : product.title}
                      </h4>
                      <div className="text-xs font-black text-amber-600 font-mono">
                        {product.price * quantity} ₪
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          onClick={() => updateQuantity(product.id, -1)}
                          className="w-6 h-6 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-xs font-black flex items-center justify-center cursor-pointer"
                        >
                          -
                        </button>
                        <span className="text-xs font-black font-mono">{quantity}</span>
                        <button
                          onClick={() => updateQuantity(product.id, 1)}
                          className="w-6 h-6 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-xs font-black flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <button
                      onClick={() => removeFromCart(product.id)}
                      className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-xl transition-all cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-4">
                <div className="flex items-center justify-between text-sm font-black">
                  <span className="text-slate-600">{isAr ? 'إجمالي الطلب:' : 'Order Total:'}</span>
                  <span className="text-xl font-mono text-slate-950 font-black">{cartTotal} ₪</span>
                </div>

                <button
                  onClick={() => {
                    setIsCartOpen(false);
                    setIsCheckoutModalOpen(true);
                  }}
                  className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  <span>{isAr ? 'إدخال التفاصيل الشخصية وتأكيد الطلب 📝' : 'Enter Details & Place Order 📝'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Checkout Form Modal */}
      {isCheckoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-6 text-right rtl:text-right ltr:text-left">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 text-amber-500 rounded-xl">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {isAr ? 'تفاصيل المشتري والعنوان للتوصيل 📝' : 'Customer & Shipping Details 📝'}
                  </h3>
                  <p className="text-xs text-slate-500 font-semibold">
                    {isAr ? 'يرجى إدخال تفاصيلك لتسجيل الطلب.' : 'Please provide your name, phone & delivery address.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCheckoutModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmOrderSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isAr ? 'اسم المشتري الكامل *' : 'Full Customer Name *'}</span>
                </label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={e => setCustName(e.target.value)}
                  placeholder={isAr ? 'مثال: أحمد عبد الله' : 'e.g. John Doe'}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isAr ? 'رقم الهاتف والواتساب للتواصل *' : 'Phone / WhatsApp *'}</span>
                </label>
                <input
                  type="tel"
                  required
                  value={custPhone}
                  onChange={e => setCustPhone(e.target.value)}
                  placeholder="059xxxxxxx / +972..."
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isAr ? 'البريد الإلكتروني (اختياري)' : 'Customer Email (Optional)'}</span>
                </label>
                <input
                  type="email"
                  value={custEmail}
                  onChange={e => setCustEmail(e.target.value)}
                  placeholder="example@domain.com"
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isAr ? 'المدينة والعنوان بالتفصيل *' : 'City & Delivery Address *'}</span>
                </label>
                <input
                  type="text"
                  required
                  value={custAddress}
                  onChange={e => setCustAddress(e.target.value)}
                  placeholder={isAr ? 'مثال: رام الله - شارع الإرسال - عمارة الأمل' : 'City, Street name, building...'}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isAr ? 'طريقة الدفع' : 'Payment Method'}</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setCustPaymentMethod('cash')}
                    className={`p-3 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                      custPaymentMethod === 'cash'
                        ? 'bg-amber-500/10 border-amber-500 text-amber-700 font-black'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    💵 {isAr ? 'نقداً عند الاستلام' : 'Cash'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustPaymentMethod('card')}
                    className={`p-3 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                      custPaymentMethod === 'card'
                        ? 'bg-amber-500/10 border-amber-500 text-amber-700 font-black'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    💳 {isAr ? 'بطاقة ائتمان' : 'Card'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustPaymentMethod('escrow')}
                    className={`p-3 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                      custPaymentMethod === 'escrow'
                        ? 'bg-amber-500/10 border-amber-500 text-amber-700 font-black'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    🔒 {isAr ? 'محفظة Escrow' : 'Escrow'}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isAr ? 'ملاحظات إضافية (اختياري)' : 'Notes (Optional)'}</span>
                </label>
                <textarea
                  rows={2}
                  value={custNotes}
                  onChange={e => setCustNotes(e.target.value)}
                  placeholder={isAr ? 'ملاحظات التوصيل...' : 'Delivery instructions...'}
                  className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:ring-2 focus:ring-amber-500 outline-none resize-none"
                />
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <div className="flex justify-between items-center text-xs font-black text-slate-800">
                  <span>{isAr ? 'ملخص المنتجات المطلوبة:' : 'Items Summary:'}</span>
                  <span className="text-amber-600 font-mono font-black">{cartTotal} ₪</span>
                </div>
                <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                  {cart.map(({ product, quantity }) => (
                    <div key={product.id} className="flex items-center justify-between text-xs text-slate-700">
                      <div className="flex items-center gap-2 truncate">
                        <img src={product.image || DEFAULT_FALLBACK_IMAGE} alt={product.title} className="w-8 h-8 rounded-lg object-cover bg-slate-200 shrink-0" />
                        <span className="font-bold truncate">{isAr ? (product.arTitle || product.title) : product.title}</span>
                        <span className="text-slate-400 font-mono">x{quantity}</span>
                      </div>
                      <span className="font-mono font-bold shrink-0">{product.price * quantity} ₪</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="submit"
                  disabled={isSubmittingOrder}
                  className="flex-1 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSubmittingOrder ? (isAr ? 'جاري التسجيل...' : 'Submitting...') : (isAr ? 'تأكيد وإرسال الطلب 🚀' : 'Confirm & Place Order 🚀')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCheckoutModalOpen(false)}
                  className="px-5 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Orders History Modal */}
      {isMyOrdersOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-6 text-right rtl:text-right ltr:text-left">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 bg-amber-500/10 text-amber-500 rounded-xl">
                  <Package className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {isAr ? 'سجل طلباتك في متجر سيسترو 📦' : 'My Store Orders History 📦'}
                  </h3>
                  <p className="text-xs text-slate-500 font-semibold">
                    {isAr ? 'متابعة حالة الطلبات وقائمة المنتجات المطلوبة.' : 'Track order status and item details.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsMyOrdersOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {allOrders.length === 0 ? (
              <div className="py-16 text-center space-y-3">
                <Package className="w-12 h-12 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-400">
                  {isAr ? 'لا توجد طلبات مسجلة بالمتجر حتى الآن.' : 'No store orders found yet.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {allOrders.map(ord => {
                  const badge = getStatusBadge(ord.status);
                  return (
                    <div
                      key={ord.id}
                      className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-4 hover:border-amber-400/80 transition-all shadow-sm"
                    >
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-800 font-mono font-extrabold text-xs rounded-lg">
                            #{ord.id}
                          </span>
                          <span className="text-[10px] text-slate-500 font-bold">
                            {ord.createdAtFormatted || new Date(ord.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <span className={`px-3 py-1 rounded-full text-xs font-black border ${badge.bg}`}>
                          {badge.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white p-3.5 rounded-xl border border-slate-100">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 block">{isAr ? 'المشتري:' : 'Customer:'}</span>
                          <span className="font-extrabold text-slate-900">{ord.customerName}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 block">{isAr ? 'الهاتف:' : 'Phone:'}</span>
                          <span className="font-mono font-bold text-slate-900">{ord.customerPhone}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 block">{isAr ? 'العنوان:' : 'Address:'}</span>
                          <span className="font-bold text-slate-900 truncate block">{ord.customerAddress}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ord.items?.map((item, idx) => (
                          <div key={idx} className="p-2 bg-white rounded-xl border border-slate-100 flex items-center gap-2 text-xs">
                            <img src={item.image || DEFAULT_FALLBACK_IMAGE} alt={item.title} className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="font-extrabold text-slate-900 truncate">{item.arTitle || item.title}</div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {item.price} ₪ × {item.quantity} = <span className="font-black text-amber-600">{item.price * item.quantity} ₪</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs font-black">
                        <div>
                          <span className="text-slate-500">{isAr ? 'المبلغ الإجمالي:' : 'Total:'} </span>
                          <span className="text-amber-600 font-mono text-base font-black">{ord.totalAmount} ₪</span>
                        </div>
                        <button
                          onClick={() => {
                            const msg = encodeURIComponent(`مرحباً خدمة العملاء، أود الاستفسار عن طلبي رقم #${ord.id}`);
                            window.open(`https://wa.me/972599999999?text=${msg}`, '_blank');
                          }}
                          className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-xl border border-emerald-200 transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{isAr ? 'استفسار واتساب' : 'Inquire'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Success Confirmation Modal */}
      {orderSuccessModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 text-center space-y-4 border border-slate-200 shadow-2xl animate-scale-up text-right rtl:text-right ltr:text-left">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10 animate-bounce" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-lg font-black text-slate-900">
                {isAr ? 'تم تسليم الطلب وحفظ البيانات بنجاح! 🎉' : 'Order Placed Successfully! 🎉'}
              </h3>
              {lastSubmittedOrder && (
                <span className="inline-block px-3 py-1 bg-amber-500/10 text-amber-700 font-mono font-black text-xs rounded-full border border-amber-500/20">
                  {isAr ? `رقم الطلب: #${lastSubmittedOrder.id}` : `Order #${lastSubmittedOrder.id}`}
                </span>
              )}
            </div>

            {lastSubmittedOrder && (
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-700 space-y-2">
                <div className="flex justify-between">
                  <span className="font-bold text-slate-500">{isAr ? 'اسم المشتري:' : 'Customer:'}</span>
                  <span className="font-black text-slate-900">{lastSubmittedOrder.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold text-slate-500">{isAr ? 'العنوان والتوصيل:' : 'Address:'}</span>
                  <span className="font-black text-slate-900 truncate max-w-[200px]">{lastSubmittedOrder.customerAddress}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold text-slate-500">{isAr ? 'إجمالي المبلغ:' : 'Total:'}</span>
                  <span className="font-black text-amber-600 font-mono">{lastSubmittedOrder.totalAmount} ₪</span>
                </div>
              </div>
            )}

            <button
              onClick={() => setOrderSuccessModal(false)}
              className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl transition-all cursor-pointer"
            >
              {isAr ? 'ممتاز، حسناً 👍' : 'Great, Got it 👍'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
