(function () {
const {
  ADMIN_ACCOUNT_CONFIG,
  COUPONS,
  EXTRA_SHOT_PRICE,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_RAW_MATERIALS,
  MILK_PRICE_DELTA,
  SIZE_PRICE_DELTA,
  TESTIMONIALS,
  TOPPING_OPTIONS,
} = window.OhoData;
const {
  calculateCustomUnitPrice,
  checkPasswordRules,
  formatRupees,
  normalizePhone,
  sanitizePakistaniPhoneInput,
  validateEmail,
  validateLettersOnlyName,
  validatePassword,
  validatePhone,
  validatePostalCode,
  validateRequiredText,
  validateUniversityEmail,
} = window.OhoValidation;

// ==================== LOCAL STORAGE HELPERS ====================
function loadLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Pure-JS SHA-256 fallback so admin auth works in both secure and local HTTP contexts
async function sha256Hex(message) {
  const bytes = new TextEncoder().encode(String(message || ''));
  if (window.crypto?.subtle) {
    const hashBuf = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const msgLen = bytes.length;
  const bitLen = msgLen * 8;
  const totalLen = Math.ceil((msgLen + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes);
  padded[msgLen] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 4, bitLen >>> 0, false);
  view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
  const rotr = (n, x) => (x >>> n) | (x << (32 - n));
  const w = new Uint32Array(64);
  for (let i = 0; i < totalLen; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
      const s1 = rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

// ==================== API CLIENT (NODE.JS + MYSQL) ====================
const API_BASE = window.location.protocol === 'file:' ? 'http://localhost:3000/api' : '/api';

async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.authToken) {
    headers.Authorization = `Bearer ${state.authToken}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ==================== APPLICATION STATE ====================
const state = {
  activeView: 'home',
  heroSlideIndex: 0,
  menuFilter: 'All',
  menuSearch: '',
  adminTab: 'analytics',
  adminOrderFilter: 'All',
  adminOrderSearch: '',
  adminProductFilter: 'All',
  adminProductSearch: '',
  authMode: 'login',
  paymentMethod: 'ONLINE',
  redeemPoints: false,
  apiOnline: false,
  authToken: loadLS('oho_jwt_v1', null),
  serverUser: loadLS('oho_server_user_v1', null),
  adminCustomerCount: null,
  products: loadLS('oho_products_v1', INITIAL_PRODUCTS),
  coupons: COUPONS,
  toppings: TOPPING_OPTIONS,
  materials: loadLS('oho_materials_v1', INITIAL_RAW_MATERIALS),
  orders: loadLS('oho_orders_v1', INITIAL_ORDERS).map((o) =>
    o.id === 'OHO-1041' && o.reviewPromptDismissed === undefined
      ? { ...o, reviewSubmitted: true, reviewPromptDismissed: true }
      : o,
  ),
  reviews: loadLS('oho_reviews_v1', TESTIMONIALS),
  reviewDraft: { orderId: null, rating: 0 },
  cart: loadLS('oho_cart_v1', []),
  wishlist: loadLS('oho_wishlist_v1', []),
  // Enforce customer role on stored user records to prevent local role tampering
  users: loadLS('oho_users_v1', []).map((u) => ({ ...u, role: 'customer' })),
  currentUserEmail: loadLS('oho_current_user_v1', null),
  adminSession: (() => {
    const saved = loadLS('oho_admin_session_v1', null);
    if (
      saved &&
      saved.email === ADMIN_ACCOUNT_CONFIG.email &&
      saved.tokenHash === ADMIN_ACCOUNT_CONFIG.passHash
    ) {
      return saved;
    }
    return null;
  })(),
  appliedCoupon: (() => {
    const saved = loadLS('oho_coupon_v1', null);
    return saved && saved.code ? saved : null;
  })(),
  verifiedStudent: loadLS('oho_verified_student_v1', null),
  pendingOtp: null,
  showCheckoutStudentVerify: false,
  messages: loadLS('oho_messages_v1', []),
  newsletter: loadLS('oho_newsletter_v1', []),
  deliveryDraft: (() => {
    const saved = loadLS('oho_delivery_v1', {
      fullName: '',
      phone: '03',
      email: '',
      address: '',
      city: '',
      postalCode: '',
    });
    return {
      ...saved,
      phone: saved.phone ? sanitizePakistaniPhoneInput(saved.phone) : '03',
    };
  })(),
  customizer: {
    productId: INITIAL_PRODUCTS.find((p) => !p.isFood)?.id || INITIAL_PRODUCTS[0].id,
    size: 'Medium',
    milkType: 'Regular',
    temperature: 'Hot',
    sugarLevel: 'Classic',
    extraShot: false,
    toppings: [],
    quantity: 1,
  },
  lastConfirmedOrderId: null,
  postLoginView: null,
};

function isAdminAuthenticated() {
  if (state.apiOnline && state.authToken && state.serverUser) {
    return state.serverUser.role === 'admin';
  }
  return Boolean(
    state.adminSession &&
      state.adminSession.email === ADMIN_ACCOUNT_CONFIG.email &&
      state.adminSession.tokenHash === ADMIN_ACCOUNT_CONFIG.passHash,
  );
}

function getCurrentUser() {
  if (state.serverUser && state.authToken) {
    return state.serverUser;
  }
  if (!state.currentUserEmail) return null;
  if (isAdminAuthenticated() && state.currentUserEmail === ADMIN_ACCOUNT_CONFIG.email) {
    return {
      name: ADMIN_ACCOUNT_CONFIG.name,
      email: ADMIN_ACCOUNT_CONFIG.email,
      role: 'admin',
      loyaltyPoints: 0,
      pointsEarned: 0,
      pointsUsed: 0,
    };
  }
  return state.users.find((u) => u.email === state.currentUserEmail) || null;
}

function isStudentVerified() {
  const user = getCurrentUser();
  if (user?.isVerifiedStudent && user?.uniEmail) return true;
  return Boolean(state.verifiedStudent?.uniEmail);
}

function getVerifiedStudentEmail() {
  const user = getCurrentUser();
  if (user?.isVerifiedStudent && user?.uniEmail) return user.uniEmail;
  return state.verifiedStudent?.uniEmail || null;
}

function isCustomerSignedIn() {
  const user = getCurrentUser();
  return Boolean(user && user.role !== 'admin');
}

// FIRST20 belongs to an account's first order: any earlier order on this account uses it up.
function hasUserPlacedOrder() {
  const user = getCurrentUser();
  if (!user || user.role === 'admin') return false;
  const email = String(user.email || '').toLowerCase();
  return state.orders.some((o) => String(o.userEmail || '').toLowerCase() === email);
}

function hasPhoneUsedFirstOrder(rawPhone) {
  if (hasUserPlacedOrder()) return true;
  const norm = normalizePhone(rawPhone);
  if (!norm || norm.length < 11) return false;
  return state.orders.some((o) => normalizePhone(o.delivery?.phone) === norm);
}

function syncPhoneInputs(phone, sourceEl = null) {
  for (const id of ['del-phone', 'cart-coupon-phone']) {
    const el = document.getElementById(id);
    if (el && el !== sourceEl && el.value !== phone) {
      el.value = phone;
    }
  }
}

function getActiveCheckoutPhone() {
  const delVal = document.getElementById('del-phone')?.value || '';
  const cartVal = document.getElementById('cart-coupon-phone')?.value || '';
  const user = getCurrentUser();
  if (state.activeView === 'checkout' && delVal) return delVal;
  if (cartVal && cartVal.length > 2) return cartVal;
  if (delVal && delVal.length > 2) return delVal;
  return state.deliveryDraft.phone || user?.phone || cartVal || delVal || '';
}

function persistAll() {
  saveLS('oho_jwt_v1', state.authToken);
  saveLS('oho_server_user_v1', state.serverUser);
  saveLS('oho_products_v1', state.products);
  saveLS('oho_materials_v1', state.materials);
  saveLS('oho_orders_v1', state.orders);
  saveLS('oho_reviews_v1', state.reviews);
  saveLS('oho_cart_v1', state.cart);
  saveLS('oho_wishlist_v1', state.wishlist);
  saveLS('oho_users_v1', state.users);
  saveLS('oho_current_user_v1', state.currentUserEmail);
  saveLS('oho_admin_session_v1', state.adminSession);
  saveLS('oho_coupon_v1', state.appliedCoupon);
  saveLS('oho_verified_student_v1', state.verifiedStudent);
  saveLS('oho_messages_v1', state.messages);
  saveLS('oho_newsletter_v1', state.newsletter);
  saveLS('oho_delivery_v1', state.deliveryDraft);
}

async function fetchAdminDashboardFromServer() {
  if (!state.apiOnline || !isAdminAuthenticated()) return;
  try {
    const dash = await apiFetch('/admin/dashboard');
    state.orders = dash.orders;
    state.materials = dash.materials;
    state.messages = dash.messages;
    state.adminCustomerCount = dash.customerCount;
    persistAll();
    renderAll();
    return true;
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      state.authToken = null;
      state.serverUser = null;
      state.adminSession = null;
      persistAll();
      renderAll();
    }
  }
}

let cartSyncScheduled = false;
let cartSyncRunning = false;
let cartSyncPending = false;
function scheduleCartSync() {
  if (!state.apiOnline || !isCustomerSignedIn() || cartSyncScheduled) return;
  cartSyncScheduled = true;
  queueMicrotask(async () => {
    cartSyncScheduled = false;
    if (cartSyncRunning) {
      cartSyncPending = true;
      return;
    }
    cartSyncRunning = true;
    try {
      do {
        cartSyncPending = false;
        if (!state.apiOnline || !isCustomerSignedIn()) break;
        await apiFetch('/cart', {
          method: 'PUT',
          body: JSON.stringify({ items: state.cart }),
        });
      } while (cartSyncPending);
    } catch {}
    finally {
      cartSyncRunning = false;
    }
  });
}

function mergeGuestAndServerCart(guestCart, serverCart) {
  const merged = (Array.isArray(serverCart) ? serverCart : []).map((i) => ({ ...i }));
  for (const g of guestCart || []) {
    const prod = state.products.find((p) => p.id === g.productId);
    if (!prod || prod.stock <= 0) continue;
    const gSig = JSON.stringify(g.customization || {});
    const existing = merged.find(
      (m) => m.productId === g.productId && JSON.stringify(m.customization || {}) === gSig,
    );
    const totalForProd = merged
      .filter((m) => m.productId === g.productId)
      .reduce((s, m) => s + m.quantity, 0);
    const room = Math.max(0, prod.stock - totalForProd);
    const addQty = Math.min(g.quantity, room);
    if (addQty <= 0) continue;
    if (existing) {
      existing.quantity += addQty;
    } else {
      merged.push({ ...g, quantity: addQty });
    }
  }
  return merged;
}

async function bootstrapFromServer(options = {}) {
  try {
    const data = await apiFetch('/bootstrap');
    state.apiOnline = true;
    if (Array.isArray(data.products) && data.products.length > 0) {
      state.products = data.products;
    }
    if (Array.isArray(data.coupons) && data.coupons.length > 0) {
      state.coupons = data.coupons;
      if (state.appliedCoupon) {
        const refreshedCoupon = state.coupons.find((c) => c.code === state.appliedCoupon.code);
        state.appliedCoupon = refreshedCoupon || null;
      }
    }
    if (Array.isArray(data.toppings) && data.toppings.length > 0) {
      state.toppings = data.toppings;
      window.OhoData.TOPPING_OPTIONS = data.toppings;
    }
    if (Array.isArray(data.reviews)) {
      state.reviews = data.reviews;
    }
    if (data.user) {
      state.serverUser = data.user;
      state.currentUserEmail = data.user.email;
      if (data.user.role === 'admin') {
        state.adminSession = {
          email: data.user.email,
          name: data.user.name,
          tokenHash: ADMIN_ACCOUNT_CONFIG.passHash,
        };
      } else {
        state.adminSession = null;
      }
      if (Array.isArray(data.orders)) {
        state.orders = data.orders;
      }
      if (data.user.role !== 'admin') {
        if (options.mergeGuestCartWishlist) {
          if (state.cart.length > 0) {
            state.cart = mergeGuestAndServerCart(state.cart, data.cart);
            try {
              const cartRes = await apiFetch('/cart', {
                method: 'PUT',
                body: JSON.stringify({ items: state.cart }),
              });
              if (Array.isArray(cartRes.cart)) state.cart = cartRes.cart;
            } catch {}
          } else if (Array.isArray(data.cart)) {
            state.cart = data.cart;
          }
          if (state.wishlist.length > 0) {
            const mergedWish = [...new Set([...(data.wishlist || []), ...state.wishlist])];
            try {
              const wishRes = await apiFetch('/wishlist', {
                method: 'PUT',
                body: JSON.stringify({ productIds: mergedWish }),
              });
              state.wishlist = Array.isArray(wishRes.wishlist) ? wishRes.wishlist : mergedWish;
            } catch {
              state.wishlist = mergedWish;
            }
          } else if (Array.isArray(data.wishlist)) {
            state.wishlist = data.wishlist;
          }
        } else {
          if (Array.isArray(data.cart)) state.cart = data.cart;
          if (Array.isArray(data.wishlist)) state.wishlist = data.wishlist;
        }
      }
    } else if (state.authToken) {
      // Token expired or invalid
      state.authToken = null;
      state.serverUser = null;
      state.adminSession = null;
      state.currentUserEmail = null;
    }
    persistAll();
    renderAll();
    if (isAdminAuthenticated()) {
      return await fetchAdminDashboardFromServer();
    }
  } catch {
    state.apiOnline = false;
  }
}

// ==================== TOAST NOTIFICATIONS ====================
let toastTimer = null;
function showToast(type, text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.className = `toast show ${type}`;
  el.textContent = (type === 'success' ? '✓ ' : '⚠ ') + text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, 3400);
}

// ==================== NAVIGATION ====================
const loginChoice = document.getElementById('login-choice');
const mobileToggle = document.getElementById('mobile-menu-toggle');
const mobileDrawer = document.getElementById('mobile-drawer');

function setMobileMenu(open) {
  mobileDrawer.classList.toggle('open', open);
  mobileToggle.setAttribute('aria-expanded', String(open));
}

function navigateTo(view) {
  // Checkout needs a signed-in customer so the order, FIRST20 and saved details belong to an account.
  if (view === 'checkout' && !isCustomerSignedIn()) {
    state.postLoginView = 'checkout';
    state.authMode = 'login';
    showToast('error', 'Please sign in or create an account to check out.');
    view = 'auth';
  } else if (view !== 'auth') {
    state.postLoginView = null;
  }
  loginChoice.close();
  if (document.getElementById('cart-drawer').classList.contains('open')) closeCart();
  if (view === 'admin' && location.hash !== '#admin') {
    history.pushState(null, '', '#admin');
  } else if (view !== 'admin' && location.hash === '#admin') {
    history.pushState(null, '', location.pathname + location.search);
  }
  if (state.activeView === 'admin' && view !== 'admin') {
    adminView.resetLogin();
    document.getElementById('adm-new-item').close();
  }
  state.activeView = view;
  document.querySelectorAll('.view-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.view === view);
  });
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    if (btn.classList.contains('nav-link') || btn.closest('#mobile-drawer')) {
      const current = btn.dataset.nav === view;
      btn.classList.toggle('active', current);
      if (current) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  });
  setMobileMenu(false);
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderAll();
}

// After signing in from the checkout prompt, continue to checkout.
function resumeAfterAuth() {
  const target = state.postLoginView;
  if (!target || !isCustomerSignedIn()) return;
  state.postLoginView = null;
  navigateTo(target);
}

// ==================== CART OPERATIONS ====================
const DEFAULT_CUSTOMIZATION = {
  size: 'Medium',
  milkType: 'Regular',
  temperature: 'Hot',
  sugarLevel: 'Classic',
  extraShot: false,
  toppings: [],
  isFood: false,
};

function getProductQtyInCart(productId) {
  return state.cart
    .filter((item) => item.productId === productId)
    .reduce((sum, item) => sum + item.quantity, 0);
}

function getRemainingStock(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return 0;
  return Math.max(0, product.stock - getProductQtyInCart(productId));
}

function addToCart(product, customization = DEFAULT_CUSTOMIZATION, quantity = 1, silent = false) {
  if (!product) return false;
  const qtyToAdd = Math.max(1, Number(quantity) || 1);
  if (product.stock <= 0) {
    if (!silent) showToast('error', `${product.name} is currently out of stock.`);
    return false;
  }
  const inCart = getProductQtyInCart(product.id);
  const remaining = Math.max(0, product.stock - inCart);
  if (inCart + qtyToAdd > product.stock) {
    if (!silent) {
      showToast(
        'error',
        remaining === 0
          ? `Maximum available stock (${product.stock}) for ${product.name} is already in your cart.`
          : `Only ${remaining} more ${product.name} available in stock (${product.stock} total).`,
      );
    }
    return false;
  }

  const isFood = Boolean(product.isFood);
  const normalizedCust = isFood
    ? { ...DEFAULT_CUSTOMIZATION, isFood: true }
    : { ...customization, isFood: false, toppings: [...(customization.toppings || [])] };
  const unitPrice = calculateCustomUnitPrice(product.price, normalizedCust, isFood);
  const sig = JSON.stringify(normalizedCust);
  const existing = state.cart.find(
    (item) => item.productId === product.id && JSON.stringify(item.customization) === sig,
  );
  if (existing) {
    existing.quantity += qtyToAdd;
  } else {
    state.cart.push({
      cartItemId: `${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      name: product.name,
      image: product.image,
      isFood,
      unitPrice,
      quantity: qtyToAdd,
      customization: normalizedCust,
    });
  }
  persistAll();
  scheduleCartSync();
  renderAll();
  const badge = document.getElementById('nav-cart-count');
  if (badge) {
    badge.classList.remove('bump');
    void badge.offsetWidth;
    badge.classList.add('bump');
  }
  if (!silent) showToast('success', `Added ${qtyToAdd}× ${product.name} to your cart.`);
  return true;
}

function updateCartItemQty(cartItemId, delta) {
  const idx = state.cart.findIndex((i) => i.cartItemId === cartItemId);
  if (idx === -1) return;
  const item = state.cart[idx];
  if (delta > 0) {
    const product = state.products.find((p) => p.id === item.productId);
    const inCart = getProductQtyInCart(item.productId);
    if (!product || inCart + delta > product.stock) {
      showToast(
        'error',
        `Cannot add more ${item.name} — only ${product ? product.stock : 0} available in stock.`,
      );
      return;
    }
  }
  state.cart[idx].quantity += delta;
  if (state.cart[idx].quantity <= 0) {
    state.cart.splice(idx, 1);
  }
  persistAll();
  scheduleCartSync();
  renderAll();
}

function setProductQtyOnSpot(productId, targetQty, skipMenuRender = false) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return getProductQtyInCart(productId);
  const idx = state.cart.findIndex((i) => i.productId === productId);
  if (idx === -1) return 0;

  const otherQty = getProductQtyInCart(productId) - state.cart[idx].quantity;
  const minAllowed = Math.max(1, otherQty + 1);
  const clampedTotal = Math.max(minAllowed, Math.min(product.stock, targetQty));
  state.cart[idx].quantity = Math.max(1, clampedTotal - otherQty);

  persistAll();
  scheduleCartSync();
  renderNavbar();
  renderCartDrawer();
  renderCheckout();
  if (!skipMenuRender) {
    renderMenu();
    renderHome();
  }
  return getProductQtyInCart(productId);
}

function updateProductQtyOnSpot(productId, delta) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  if (delta > 0) {
    const inCart = getProductQtyInCart(productId);
    if (inCart + delta > product.stock) {
      showToast('error', `Only ${product.stock} ${product.name} available in stock.`);
      return;
    }
  }
  const idx = state.cart.findIndex((i) => i.productId === productId);
  if (idx === -1) {
    if (delta > 0) addToCart(product, DEFAULT_CUSTOMIZATION, delta);
    return;
  }
  state.cart[idx].quantity += delta;
  if (state.cart[idx].quantity <= 0) {
    state.cart.splice(idx, 1);
  }
  persistAll();
  scheduleCartSync();
  renderAll();
}

function setProductQtyOnSpot(productId, targetQty, skipMenuRender = false) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return getProductQtyInCart(productId);
  const idx = state.cart.findIndex((i) => i.productId === productId);
  if (idx === -1) return 0;

  const otherQty = getProductQtyInCart(productId) - state.cart[idx].quantity;
  const minAllowed = Math.max(1, otherQty + 1);
  const clampedTotal = Math.max(minAllowed, Math.min(product.stock, targetQty));
  state.cart[idx].quantity = Math.max(1, clampedTotal - otherQty);

  persistAll();
  scheduleCartSync();
  renderNavbar();
  renderCartDrawer();
  renderCheckout();
  if (!skipMenuRender) {
    renderMenu();
    renderHome();
  }
  return getProductQtyInCart(productId);
}

function removeCartItem(cartItemId) {
  state.cart = state.cart.filter((i) => i.cartItemId !== cartItemId);
  persistAll();
  scheduleCartSync();
  renderAll();
}

function setCartOpen(open) {
  document.getElementById('cart-backdrop').classList.toggle('open', open);
  document.getElementById('cart-drawer').classList.toggle('open', open);
  document.getElementById('open-cart-btn').setAttribute('aria-expanded', String(open));
  for (const element of document.querySelectorAll('body > .navbar, main, .site-footer, #back-to-top')) {
    element.inert = open;
  }
  document.getElementById(open ? 'close-cart-btn' : 'open-cart-btn').focus({ preventScroll: true });
}

function openCart() {
  setMobileMenu(false);
  setCartOpen(true);
}

function closeCart() {
  setCartOpen(false);
}

function getCartTotals(paymentMethod = state.paymentMethod) {
  const subtotal = Math.round(
    state.cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  );
  let couponDiscount = 0;
  if (state.appliedCoupon && subtotal > 0) {
    couponDiscount = Math.round((subtotal * state.appliedCoupon.discountPercentage) / 100);
  }
  const user = getCurrentUser();
  let loyaltyDiscount = 0;
  let loyaltyPointsUsed = 0;
  if (user && state.redeemPoints && user.loyaltyPoints >= 100) {
    const maxBlocks = Math.floor(user.loyaltyPoints / 100);
    const maxAllowedBlocks = Math.floor(Math.max(0, subtotal - couponDiscount));
    const blocks = Math.min(maxBlocks, maxAllowedBlocks);
    loyaltyPointsUsed = blocks * 100;
    loyaltyDiscount = blocks * 1;
  }
  const discountedSubtotal = Math.max(0, subtotal - couponDiscount - loyaltyDiscount);
  const deliveryCharge = subtotal >= 2500 || subtotal === 0 ? 0 : 150;
  const taxRate = paymentMethod === 'COD' ? 0.16 : 0.08;
  const taxAmount = Math.round(discountedSubtotal * taxRate);
  const finalTotal = Math.round(discountedSubtotal + deliveryCharge + taxAmount);

  return {
    subtotal,
    couponDiscount,
    loyaltyDiscount,
    loyaltyPointsUsed,
    deliveryCharge,
    taxRate,
    taxAmount,
    finalTotal,
  };
}

async function applyCouponCode(rawCode, explicitPhone = null) {
  // Exact uppercase check: do NOT auto-convert lowercase or mixed-case input
  const code = String(rawCode || '').trim();
  if (!code) return { ok: false, message: 'Please enter a coupon code.' };
  if (code !== code.toUpperCase() || !/^[A-Z0-9]+$/.test(code)) {
    return {
      ok: false,
      message: `Coupon "${code}" is invalid. Coupon codes must be entered in exact UPPERCASE letters (FIRST20 or STUDENT10).`,
    };
  }
  const found = state.coupons.find((c) => c.code === code);
  if (!found) {
    return { ok: false, message: `Coupon "${code}" is invalid. Use FIRST20 or STUDENT10.` };
  }

  if (found.code === 'FIRST20') {
    const rawPhone = String(explicitPhone !== null ? explicitPhone : getActiveCheckoutPhone() || '').trim();
    const phoneErr = validatePhone(rawPhone);
    if (phoneErr) {
      return {
        ok: false,
        needsPhone: true,
        message: phoneErr,
      };
    }
    let used = hasPhoneUsedFirstOrder(rawPhone);
    if (!used && state.apiOnline) {
      try {
        const check = await apiFetch('/orders/check-first-phone', {
          method: 'POST',
          body: JSON.stringify({ phone: rawPhone }),
        });
        used = Boolean(check?.used);
      } catch {
        // Fall back to local check if request fails
      }
    }
    if (used) {
      return {
        ok: false,
        message: 'FIRST20 is valid on first orders only — this account or phone number already placed an order.',
      };
    }
    state.deliveryDraft.phone = rawPhone;
    syncPhoneInputs(rawPhone);
  }

  if (found.code === 'STUDENT10') {
    if (!isStudentVerified()) {
      state.showCheckoutStudentVerify = true;
      renderAll();
      return {
        ok: false,
        message: 'Verify your university email with OTP first to unlock STUDENT10 (10% off every order).',
      };
    }
  }

  state.appliedCoupon = found;
  const cartPhoneInp = document.getElementById('cart-coupon-phone');
  if (cartPhoneInp && document.activeElement !== cartPhoneInp) {
    const activeUser = getCurrentUser();
    const acctPhone = activeUser?.role === 'customer' ? activeUser.phone : '';
    const saved =
      state.deliveryDraft.phone && state.deliveryDraft.phone.length > 2
        ? state.deliveryDraft.phone
        : acctPhone || state.deliveryDraft.phone || '';
    const sanitized = saved ? sanitizePakistaniPhoneInput(saved) : '03';
    cartPhoneInp.value = sanitized.startsWith('03') ? sanitized : '03';
  }

  const cartFb = document.getElementById('cart-coupon-feedback');
  if (cartFb) delete cartFb.dataset.hasError;
  persistAll();
  renderAll();
  return {
    ok: true,
    message:
      found.code === 'FIRST20'
        ? 'FIRST20 applied (20% off — verified for first-time phone numbers at checkout).'
        : `STUDENT10 applied (10% off for verified student ${getVerifiedStudentEmail()}).`,
  };
}

// ==================== CARD TEMPLATE ====================
function renderCoffeeCardHTML(product) {
  const wishlisted = state.wishlist.includes(product.id);
  const qty = getProductQtyInCart(product.id);
  const atStockLimit = qty >= product.stock;
  const stockClass = product.stock <= 0 ? 'out' : product.stock <= 10 ? 'low' : '';
  const stockLabel =
    product.stock <= 0
      ? 'Sold Out'
      : product.stock <= 10
        ? `Only ${product.stock} left in stock`
        : `${product.stock} in stock`;

  return `
    <article class="coffee-card">
      <div class="coffee-card-media">
        <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy" />
        <button type="button" class="wishlist-btn ${wishlisted ? 'saved' : ''}" data-action="wishlist" data-id="${escapeHtml(product.id)}" aria-pressed="${wishlisted}" aria-label="Toggle wishlist for ${escapeHtml(product.name)}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${wishlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        </button>
        ${product.badge ? `<span class="card-badge">${escapeHtml(product.badge)}</span>` : ''}
      </div>
      <div class="coffee-card-body">
        <div>
          <div class="card-header-row">
            <h3 class="card-title">${escapeHtml(product.name)}</h3>
            <span class="card-price">${formatRupees(product.price)}</span>
          </div>
          <p class="card-desc">${escapeHtml(product.description)}</p>
          <div class="stock-pill ${stockClass}">${stockLabel}</div>
        </div>
        <div class="card-actions">
          ${
            product.isFood
              ? ''
              : `<button type="button" class="btn btn-outline btn-sm" data-action="customize" data-id="${escapeHtml(product.id)}">
                  Customize
                </button>`
          }
          ${
            qty > 0
              ? `<div class="qty-stepper">
                  <button type="button" class="qty-btn" data-action="spot-minus" data-id="${escapeHtml(product.id)}" aria-label="Decrease ${escapeHtml(product.name)}">-</button>
                  <input type="number" class="qty-val qty-input" data-action="spot-qty-input" data-id="${escapeHtml(product.id)}" value="${qty}" min="1" max="${Math.max(1, product.stock)}" inputmode="numeric" aria-label="Enter quantity for ${escapeHtml(product.name)}" />
                  <button type="button" class="qty-btn plus" data-action="spot-plus" data-id="${escapeHtml(product.id)}" aria-label="Increase ${escapeHtml(product.name)}" ${atStockLimit ? 'disabled title="Stock limit reached"' : ''}>+</button>
                </div>`
              : `<button type="button" class="btn btn-gold btn-sm" data-action="add-cart" data-id="${escapeHtml(product.id)}" ${product.stock <= 0 ? 'disabled' : ''}>
                  ${product.stock > 0 ? 'Add to cart' : 'Sold out'}
                </button>`
          }
        </div>
      </div>
    </article>
  `;
}

// ==================== RENDER FUNCTIONS ====================
function renderNavbar() {
  const count = state.cart.reduce((s, i) => s + i.quantity, 0);
  const countEl = document.getElementById('nav-cart-count');
  if (countEl) countEl.textContent = String(count);

  const user = getCurrentUser();
  for (const id of ['nav-auth-btn', 'mobile-auth-btn']) {
    const button = document.getElementById(id);
    const label = button.querySelector('span') || button;
    if (!user) {
      label.textContent = 'Login';
      button.setAttribute('aria-haspopup', 'dialog');
    } else {
      button.removeAttribute('aria-haspopup');
      label.textContent = user.role === 'admin' ? 'Admin' :
        id === 'mobile-auth-btn' ? `Account (${user.name})` : user.name.split(' ')[0];
    }
  }
}

function renderHome() {
  const featuredEl = document.getElementById('home-featured-grid');
  if (featuredEl) {
    const picks = state.products.filter((p) => p.featured).slice(0, 4);
    featuredEl.innerHTML = picks.map(renderCoffeeCardHTML).join('');
  }

  // Personalized recommendations
  const recGrid = document.getElementById('home-recommendations-grid');
  const recKicker = document.getElementById('rec-kicker');
  const repeatBtn = document.getElementById('home-repeat-order-btn');
  const user = getCurrentUser();
  if (recKicker) {
    recKicker.textContent = user ? `For ${user.name}` : 'Recommended';
  }
  if (repeatBtn) {
    if (state.orders.length > 0) {
      repeatBtn.classList.remove('hidden');
      repeatBtn.textContent = 'Repeat order';
    } else {
      repeatBtn.classList.add('hidden');
    }
  }
  if (recGrid) {
    const recIds = [
      'prod-caramel-macchiato',
      'prod-brownie',
      'prod-croissant',
      'prod-iced-caramel-latte',
    ];
    const recs = recIds
      .map((id) => state.products.find((p) => p.id === id))
      .filter(Boolean);
    const displayRecs = recs.length >= 4 ? recs : state.products.slice(0, 4);
    recGrid.innerHTML = displayRecs
      .map((item) => {
        const q = getProductQtyInCart(item.id);
        return `
          <div class="mini-rec-card">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy" />
            <div style="min-width: 0; flex: 1;">
              <h4 style="font-size: 0.96rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(item.name)}</h4>
              <div class="font-mono-num gold-text" style="font-size: 0.78rem; margin-bottom: 6px;">${formatRupees(item.price)}</div>
              ${
                q > 0
                  ? `<div class="qty-stepper" style="padding: 2px;">
                      <button type="button" class="qty-btn" style="width: 24px; height: 24px; font-size: 0.9rem;" data-action="spot-minus" data-id="${escapeHtml(item.id)}">-</button>
                      <span class="qty-val" style="font-size: 0.75rem;">${q}</span>
                      <button type="button" class="qty-btn plus" style="width: 24px; height: 24px; font-size: 0.9rem;" data-action="spot-plus" data-id="${escapeHtml(item.id)}" ${q >= item.stock ? 'disabled title="Stock limit reached"' : ''}>+</button>
                    </div>`
                  : `<button type="button" style="font-size: 0.82rem; color: var(--fb-gold); font-weight: 600;" data-action="add-cart" data-id="${escapeHtml(item.id)}" ${item.stock <= 0 ? 'disabled' : ''}>${item.stock > 0 ? '+ Quick add' : 'Sold out'}</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  // Elegant 2-Coupon Privileges Showcase
  const privEl = document.getElementById('home-privileges-grid');
  if (privEl) {
    privEl.innerHTML = state.coupons.map((c) => {
      const applied = state.appliedCoupon?.code === c.code;
      const isStu = c.code === 'STUDENT10';
      return `
        <div class="privilege-card">
          <div>
            <div class="privilege-top" style="margin-bottom: 12px;">
              <span class="privilege-code-tag">${escapeHtml(c.code)}</span>
              <span style="font-size: 0.76rem; color: var(--fb-gold-muted);">${escapeHtml(c.ruleLabel)}</span>
            </div>
            <div class="font-mono-num" style="font-size: 1.85rem; font-weight: 700; margin-bottom: 6px;">${c.discountPercentage}% OFF</div>
            <h3 style="font-size: 1.1rem; margin-bottom: 6px;">${escapeHtml(c.title)}</h3>
            <p class="muted-text" style="font-size: 0.85rem;">${escapeHtml(c.description)}</p>
          </div>
          <div style="display: flex; gap: 10px; flex-wrap: wrap;">
            <button type="button" class="btn ${applied ? 'btn-outline' : 'btn-gold'} btn-sm" data-action="apply-coupon-quick" data-code="${escapeHtml(c.code)}">
              ${applied ? 'Applied to cart' : `Apply ${escapeHtml(c.code)}`}
            </button>
            ${
              isStu && !isStudentVerified()
                ? `<button type="button" class="btn btn-outline btn-sm" data-nav="offers">Verify Student Email →</button>`
                : ''
            }
          </div>
        </div>
      `;
    }).join('');
  }

  // Reviews are intentionally not shown on the homepage; they open from the footer link.
}

function renderStarsHTML(rating = 5) {
  const count = Math.max(1, Math.min(5, Math.round(Number(rating) || 5)));
  return `<div class="review-stars" aria-label="${count} out of 5 stars">${Array.from({ length: 5 }, (_, idx) => {
    const filled = idx < count;
    return `<svg width="15" height="15" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" style="opacity: ${filled ? '1' : '0.35'};"><path d="M12 2L15 8.5L22 9.3L17 14L18.5 21L12 17.5L5.5 21L7 14L2 9.3L9 8.5L12 2Z"/></svg>`;
  }).join('')}</div>`;
}

function renderReviewCardHTML(t) {
  const desc = String(t.quote || '').trim();
  return `
    <blockquote class="surface-card" style="display: flex; flex-direction: column; justify-content: space-between; gap: 14px;">
      <div>
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px;">
          ${renderStarsHTML(t.rating || 5)}
          <span class="font-mono-num" style="font-size: 0.72rem; color: var(--fb-gold-muted);">${Number(t.rating || 5).toFixed(1)} / 5</span>
        </div>
        ${
          desc
            ? `<p style="font-style: italic; font-size: 0.9rem; color: var(--fb-cream);">“${escapeHtml(desc)}”</p>`
            : `<p class="muted-text" style="font-size: 0.84rem;">Verified star rating — no written comment.</p>`
        }
      </div>
      <footer style="border-top: 1px solid var(--fb-border); padding-top: 12px;">
        <div style="font-family: var(--display); font-weight: 600;">${escapeHtml(t.name)}</div>
        <div style="font-size: 0.75rem; color: var(--fb-gold-muted);">${escapeHtml(t.favorite || 'OHO COFFE CO. Order')}</div>
      </footer>
    </blockquote>
  `;
}

function renderReviews() {
  const grid = document.getElementById('reviews-page-grid');
  const badge = document.getElementById('reviews-summary-badge');
  if (!grid) return;

  const total = state.reviews.length;
  const avg = total
    ? (state.reviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) / total).toFixed(1)
    : '5.0';
  if (badge) {
    badge.textContent = `${avg} ★ · ${total} Guest ${total === 1 ? 'Review' : 'Reviews'}`;
  }
  grid.innerHTML = state.reviews.map(renderReviewCardHTML).join('');
}

function updateStarPickerUI() {
  document.querySelectorAll('#review-star-picker .star-btn').forEach((btn) => {
    const val = Number(btn.dataset.reviewStar);
    btn.classList.toggle('active', val <= state.reviewDraft.rating);
  });
}

function openReviewModal(order) {
  if (!order) return;
  const backdrop = document.getElementById('review-modal-backdrop');
  if (!backdrop) return;
  state.reviewDraft = { orderId: order.id, rating: 0 };
  const infoEl = document.getElementById('review-modal-order-info');
  if (infoEl) {
    const itemsText = order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ');
    infoEl.textContent = `Order ${order.id} · ${itemsText} (Optional)`;
  }
  const descEl = document.getElementById('review-desc');
  if (descEl) descEl.value = '';
  const errEl = document.getElementById('err-review-rating');
  if (errEl) errEl.textContent = '';
  updateStarPickerUI();
  backdrop.classList.remove('hidden');
}

function closeReviewModal(dismiss = true) {
  const backdrop = document.getElementById('review-modal-backdrop');
  if (backdrop) backdrop.classList.add('hidden');
  if (dismiss && state.reviewDraft.orderId) {
    const ord = state.orders.find((o) => o.id === state.reviewDraft.orderId);
    if (ord) {
      ord.reviewPromptDismissed = true;
      persistAll();
    }
  }
  state.reviewDraft = { orderId: null, rating: 0 };
}

function checkPendingDeliveryReview() {
  if (state.activeView === 'admin') return;
  const backdrop = document.getElementById('review-modal-backdrop');
  if (!backdrop || !backdrop.classList.contains('hidden')) return;
  const pending = state.orders.find(
    (o) => o.orderStatus === 'Delivered' && !o.reviewSubmitted && !o.reviewPromptDismissed,
  );
  if (pending) {
    openReviewModal(pending);
  }
}

function renderMenu() {
  const wishCount = document.getElementById('menu-wishlist-count');
  if (wishCount) wishCount.textContent = String(state.wishlist.length);

  document.querySelectorAll('#menu-filter-bar .filter-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === state.menuFilter);
    btn.setAttribute('aria-pressed', String(btn.dataset.filter === state.menuFilter));
  });

  const q = state.menuSearch.trim().toLowerCase();
  const filtered = state.products.filter((p) => {
    const matchCat =
      state.menuFilter === 'All'
        ? true
        : state.menuFilter === 'Wishlist'
          ? state.wishlist.includes(p.id)
          : p.category === state.menuFilter;
    // Search by item name prefix / word-start letters ONLY (never match descriptions)
    const lowerName = p.name.toLowerCase();
    const matchSearch =
      !q ||
      lowerName.startsWith(q) ||
      lowerName.split(/\s+/).some((word) => word.startsWith(q));
    return matchCat && matchSearch;
  });

  const grid = document.getElementById('menu-products-grid');
  if (!grid) return;

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="surface-card" style="grid-column: 1 / -1; text-align: center; padding: 48px 24px;">
        <h3 style="font-size: 1.5rem; margin-bottom: 8px;">No menu items matched your search</h3>
        <p class="muted-text" style="margin-bottom: 18px;">Try entering the starting letters of an item name or switching back to All categories.</p>
        <button type="button" class="btn btn-gold btn-sm" id="reset-menu-filters">Show All Items</button>
      </div>
    `;
  } else {
    grid.innerHTML = filtered.map(renderCoffeeCardHTML).join('');
  }
}

function renderCustomizer() {
  const coffees = state.products.filter((p) => !p.isFood);
  if (!coffees.some((p) => p.id === state.customizer.productId) && coffees[0]) {
    state.customizer.productId = coffees[0].id;
  }

  const baseSelect = document.getElementById('cust-base-select');
  if (baseSelect) {
    baseSelect.innerHTML = coffees
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}" ${p.id === state.customizer.productId ? 'selected' : ''}>${escapeHtml(p.name)} — ${formatRupees(p.price)} (${escapeHtml(p.category)})</option>`,
      )
      .join('');
  }

  const activeProd =
    coffees.find((p) => p.id === state.customizer.productId) || coffees[0];
  if (!activeProd) return;

  const remainingStock = getRemainingStock(activeProd.id);
  const inCartCount = getProductQtyInCart(activeProd.id);
  if (remainingStock > 0 && state.customizer.quantity > remainingStock) {
    state.customizer.quantity = remainingStock;
  } else if (remainingStock === 0) {
    state.customizer.quantity = 1;
  }

  // Size options
  const sizeWrap = document.getElementById('cust-size-options');
  if (sizeWrap) {
    sizeWrap.innerHTML = Object.entries(SIZE_PRICE_DELTA)
      .map(([sz, delta]) => {
        const sel = state.customizer.size === sz;
        const deltaLabel = delta === 0 ? 'Base' : delta > 0 ? `+Rs. ${delta}` : `-Rs. ${Math.abs(delta)}`;
        return `
          <button type="button" class="choice-tile ${sel ? 'selected' : ''}" data-cust-size="${sz}" style="text-align: center;">
            <div style="font-size: 0.85rem;">${sz}</div>
            <div class="font-mono-num" style="font-size: 0.72rem; opacity: 0.85;">${deltaLabel}</div>
          </button>
        `;
      })
      .join('');
  }

  // Temperature
  const tempWrap = document.getElementById('cust-temp-options');
  if (tempWrap) {
    tempWrap.innerHTML = ['Hot', 'Iced']
      .map((t) => {
        const sel = state.customizer.temperature === t;
        return `
          <button type="button" class="choice-tile ${sel ? 'selected' : ''}" data-cust-temp="${t}" style="text-align: center;">
            <div style="font-size: 0.85rem;">${t}</div>
            <div style="font-size: 0.7rem; opacity: 0.82;">${t === 'Hot' ? 'Steamed' : 'Over Ice'}</div>
          </button>
        `;
      })
      .join('');
  }

  // Milk
  const milkWrap = document.getElementById('cust-milk-options');
  if (milkWrap) {
    milkWrap.innerHTML = Object.entries(MILK_PRICE_DELTA)
      .map(([m, delta]) => {
        const sel = state.customizer.milkType === m;
        return `
          <button type="button" class="choice-tile ${sel ? 'selected' : ''}" data-cust-milk="${m}">
            <div style="font-size: 0.85rem;">${m} Milk</div>
            <div class="font-mono-num" style="font-size: 0.72rem; opacity: 0.85;">${delta === 0 ? 'Included' : `+Rs. ${delta}`}</div>
          </button>
        `;
      })
      .join('');
  }

  // Sugar
  const sugarLevels = ['No Sugar', 'Light', 'Classic', 'Sweet', 'Extra Sweet'];
  const sugarWrap = document.getElementById('cust-sugar-options');
  if (sugarWrap) {
    sugarWrap.innerHTML = sugarLevels
      .map(
        (lvl) =>
          `<button type="button" class="filter-tab ${state.customizer.sugarLevel === lvl ? 'active' : ''}" data-cust-sugar="${escapeHtml(lvl)}">${escapeHtml(lvl)}</button>`,
      )
      .join('');
  }

  // Extra shot
  const shotBtn = document.getElementById('cust-extra-shot-btn');
  if (shotBtn) {
    shotBtn.classList.toggle('soft-selected', state.customizer.extraShot);
  }

  // Toppings
  const topWrap = document.getElementById('cust-toppings-options');
  if (topWrap) {
    topWrap.innerHTML = state.toppings.map((t) => {
      const sel = state.customizer.toppings.includes(t.name);
      return `
        <button type="button" class="choice-tile ${sel ? 'soft-selected' : ''}" data-cust-topping="${escapeHtml(t.name)}" style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 0.84rem;">${escapeHtml(t.name)}</span>
          <span class="font-mono-num gold-text" style="font-size: 0.76rem;">+Rs. ${t.price}</span>
        </button>
      `;
    }).join('');
  }

  // Real Coffee Photo Preview & Spec Tags
  const previewImg = document.getElementById('cust-preview-img');
  if (previewImg) {
    previewImg.src = activeProd.image;
    previewImg.alt = activeProd.name;
  }

  const tagsEl = document.getElementById('cust-spec-tags');
  if (tagsEl) {
    const tags = [
      state.customizer.size,
      state.customizer.temperature,
      `${state.customizer.milkType} Milk`,
      state.customizer.sugarLevel,
      ...(state.customizer.extraShot ? ['Extra Shot'] : []),
      ...state.customizer.toppings,
    ];
    tagsEl.innerHTML = tags.map((t) => `<span class="cust-spec-tag">${escapeHtml(t)}</span>`).join('');
  }

  document.getElementById('cust-preview-name').textContent = activeProd.name;
  document.getElementById('cust-preview-meta').textContent = `${state.customizer.size} · ${state.customizer.temperature}`;

  const topsText = state.customizer.toppings.length ? ` · ${state.customizer.toppings.join(', ')}` : '';
  document.getElementById('cust-summary-text').textContent =
    `${activeProd.name} (${state.customizer.milkType} Milk, ${state.customizer.sugarLevel}${state.customizer.extraShot ? ', Extra Shot' : ''}${topsText})`;

  const unit = calculateCustomUnitPrice(activeProd.price, state.customizer, false);
  const total = Math.round(unit * state.customizer.quantity);
  document.getElementById('cust-live-price').textContent = formatRupees(total);
  const qtyInput = document.getElementById('cust-qty-val');
  if (qtyInput) {
    qtyInput.value = String(state.customizer.quantity);
    qtyInput.max = String(Math.max(1, remainingStock));
    qtyInput.disabled = remainingStock <= 0;
  }

  const stockInfoEl = document.getElementById('cust-stock-info');
  if (stockInfoEl) {
    stockInfoEl.textContent =
      activeProd.stock <= 0
        ? 'Currently out of stock'
        : `${remainingStock} available${inCartCount ? ` · ${inCartCount} in cart` : ''}`;
  }
  const plusBtn = document.getElementById('cust-qty-plus');
  const minusBtn = document.getElementById('cust-qty-minus');
  const addBtn = document.getElementById('cust-add-btn');
  if (plusBtn) plusBtn.disabled = remainingStock <= 0 || state.customizer.quantity >= remainingStock;
  if (minusBtn) minusBtn.disabled = state.customizer.quantity <= 1;
  if (addBtn) {
    addBtn.disabled = remainingStock <= 0;
    addBtn.textContent =
      activeProd.stock <= 0
        ? 'Sold Out'
        : remainingStock <= 0
          ? 'Stock Limit Reached in Cart'
          : 'Add to cart';
  }
}

function renderCartDrawer() {
  const body = document.getElementById('cart-drawer-body');
  const footer = document.getElementById('cart-drawer-footer');
  if (!body || !footer) return;

  if (state.cart.length === 0) {
    footer.classList.add('hidden');
    body.innerHTML = `
      <div style="text-align: center; padding: 64px 16px; display: flex; flex-direction: column; align-items: center; gap: 14px;">
        <div style="width: 60px; height: 60px; border-radius: 50%; background: var(--fb-surface); border: 1px solid var(--fb-border); display: flex; align-items: center; justify-content: center; color: var(--fb-gold);">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8Z"/></svg>
        </div>
        <h3 style="font-size: 1.4rem;">Your cart is empty</h3>
        <p class="muted-text" style="font-size: 0.85rem;">Add your favorite coffees from the menu.</p>
        <button type="button" class="btn btn-gold btn-sm" id="empty-cart-explore">Browse Menu</button>
      </div>
    `;
    return;
  }

  footer.classList.remove('hidden');
  body.innerHTML = state.cart
    .map((item) => {
      const prod = state.products.find((p) => p.id === item.productId);
      const maxStock = prod ? prod.stock : 0;
      const inCartTotal = getProductQtyInCart(item.productId);
      const atMax = inCartTotal >= maxStock;
      const isFood = Boolean(item.isFood || item.customization?.isFood);
      const subSpec = isFood
        ? 'Freshly Prepared · Bakery &amp; Bites'
        : `${escapeHtml(item.customization.size)} · ${escapeHtml(item.customization.temperature)} · ${escapeHtml(item.customization.milkType)} Milk · ${escapeHtml(item.customization.sugarLevel)}${item.customization.extraShot ? ' · Extra Shot' : ''}${item.customization.toppings.length ? ` · ${escapeHtml(item.customization.toppings.join(', '))}` : ''}`;
      return `
      <div class="cart-item-row">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
        <div style="flex: 1; min-width: 0;">
          <div style="display: flex; justify-content: space-between; gap: 8px; align-items: start;">
            <h4 style="font-size: 0.98rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(item.name)}</h4>
            <button type="button" data-action="remove-cart" data-cart-id="${escapeHtml(item.cartItemId)}" aria-label="Remove item" style="color: var(--fb-muted); padding: 2px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <p style="font-size: 0.72rem; color: var(--fb-beige); margin: 4px 0 8px;">${subSpec}</p>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div class="qty-stepper">
              <button type="button" class="qty-btn" data-action="cart-minus" data-cart-id="${escapeHtml(item.cartItemId)}" aria-label="Decrease quantity">-</button>
              <span class="qty-val">${item.quantity}</span>
              <button type="button" class="qty-btn plus" data-action="cart-plus" data-cart-id="${escapeHtml(item.cartItemId)}" aria-label="Increase quantity" ${atMax ? 'disabled title="Stock limit reached"' : ''}>+</button>
            </div>
            <div style="text-align: right;">
              <div class="font-mono-num gold-text" style="font-size: 0.9rem; font-weight: 700;">${formatRupees(item.unitPrice * item.quantity)}</div>
              ${item.quantity > 1 ? `<div class="font-mono-num" style="font-size: 0.68rem; color: var(--fb-muted);">${formatRupees(item.unitPrice)} each</div>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;
    })
    .join('');

  const totals = getCartTotals();
  document.getElementById('cart-subtotal').textContent = formatRupees(totals.subtotal);
  document.getElementById('cart-delivery').textContent =
    totals.deliveryCharge === 0 ? 'Free (Rs. 2,500+)' : formatRupees(totals.deliveryCharge);
  document.getElementById('cart-total').textContent = formatRupees(
    Math.max(0, totals.subtotal - totals.couponDiscount - totals.loyaltyDiscount) + totals.deliveryCharge,
  );

  const discRow = document.getElementById('cart-discount-row');
  const totalDisc = totals.couponDiscount + totals.loyaltyDiscount;
  if (totalDisc > 0) {
    discRow.classList.remove('hidden');
    document.getElementById('cart-discount-val').textContent = `-${formatRupees(totalDisc)}`;
  } else {
    discRow.classList.add('hidden');
  }

  const cartPhoneInp = document.getElementById('cart-coupon-phone');
  if (cartPhoneInp && document.activeElement !== cartPhoneInp) {
    const activeUser = getCurrentUser();
    const acctPhone = activeUser?.role === 'customer' ? activeUser.phone : '';
    const saved =
      state.deliveryDraft.phone && state.deliveryDraft.phone.length > 2
        ? state.deliveryDraft.phone
        : acctPhone || state.deliveryDraft.phone || '';
    const sanitized = saved ? sanitizePakistaniPhoneInput(saved) : '03';
    cartPhoneInp.value = sanitized.startsWith('03') ? sanitized : '03';
  }

  const cartFb = document.getElementById('cart-coupon-feedback');
  if (cartFb) {
    if (state.appliedCoupon) {
      cartFb.style.color = 'var(--fb-success)';
      cartFb.innerHTML = `✓ <strong>${escapeHtml(state.appliedCoupon.code)}</strong> (${state.appliedCoupon.discountPercentage}% off) applied <button type="button" data-action="remove-coupon" style="color: var(--fb-beige); text-decoration: underline; margin-left: 8px;">Remove</button>`;
    } else if (!cartFb.dataset.hasError) {
      cartFb.style.color = 'var(--fb-muted)';
      cartFb.textContent = 'Use FIRST20 for 20% off your first order or STUDENT10 for 10% off with a verified student account.';
    }
  }

  const user = getCurrentUser();
  const loyBtn = document.getElementById('cart-loyalty-toggle');
  if (user) {
    loyBtn.classList.remove('hidden');
    if (user.loyaltyPoints >= 100) {
      loyBtn.disabled = false;
      loyBtn.style.opacity = '1';
      loyBtn.classList.toggle('soft-selected', state.redeemPoints);
      document.getElementById('cart-loyalty-label').textContent = `Use Loyalty Points (${user.loyaltyPoints} pts)`;
      document.getElementById('cart-loyalty-val').textContent = state.redeemPoints
        ? `-${formatRupees(totals.loyaltyDiscount)} (-${totals.loyaltyPointsUsed} pts)`
        : 'Use (100 pts = Rs. 1)';
    } else {
      loyBtn.disabled = true;
      loyBtn.style.opacity = '0.72';
      loyBtn.classList.remove('soft-selected');
      document.getElementById('cart-loyalty-label').textContent = `Loyalty Balance: ${user.loyaltyPoints} pts`;
      document.getElementById('cart-loyalty-val').textContent = 'Min 100 pts';
    }
  } else {
    loyBtn.classList.add('hidden');
  }
}

function renderStudentVerifyWidget(mountId, context) {
  const mount = document.getElementById(mountId);
  if (!mount) return;

  if (isStudentVerified()) {
    const email = getVerifiedStudentEmail();
    const stuApplied = state.appliedCoupon?.code === 'STUDENT10';
    mount.innerHTML = `
      <div class="verified-badge" style="justify-content: space-between; width: 100%; flex-wrap: wrap;">
        <span>✓ Verified Student · <strong>${escapeHtml(email)}</strong> (10% off every order)</span>
        ${
          !stuApplied && state.cart.length > 0 && context !== 'signup'
            ? `<button type="button" class="btn btn-gold btn-sm" data-action="apply-coupon-quick" data-code="STUDENT10">Apply STUDENT10</button>`
            : ''
        }
      </div>
    `;
    return;
  }

  const pending = state.pendingOtp;
  mount.innerHTML = `
    <div class="otp-panel">
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <input type="email" class="input" data-stu-email-input="${context}" value="${escapeHtml(pending?.uniEmail || '')}" placeholder="Enter university email (e.g. name@pucit.edu.pk)" style="flex: 1; min-width: 190px; padding: 8px 12px; font-size: 0.8rem;" />
        <button type="button" class="btn btn-outline btn-sm" data-stu-send-otp="${context}">
          ${pending?.code ? 'Resend OTP' : 'Send OTP'}
        </button>
      </div>
      ${
        pending?.code
          ? `
        <div class="otp-dispatch-note">
          OTP sent to <strong>${escapeHtml(pending.uniEmail)}</strong> · Code: <strong class="font-mono-num" style="letter-spacing: 2px;">${escapeHtml(pending.code)}</strong>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <input type="text" class="input font-mono-num" data-stu-otp-input="${context}" maxlength="6" placeholder="Enter 6-digit OTP" style="flex: 1; min-width: 150px; padding: 8px 12px; font-size: 0.82rem;" />
          <button type="button" class="btn btn-gold btn-sm" data-stu-verify-otp="${context}">Verify Student</button>
        </div>
      `
          : ''
      }
      <div class="field-error" style="min-height: 0;">${escapeHtml(pending?.error || '')}</div>
    </div>
  `;
}

function renderOffers() {
  const grid = document.getElementById('offers-coupons-grid');
  if (!grid) return;
  grid.innerHTML = state.coupons.map((c) => {
    const active = state.appliedCoupon?.code === c.code;
    return `
      <div class="privilege-card" style="${active ? 'border-color: var(--fb-gold);' : ''}">
        <div>
          <div class="privilege-top" style="margin-bottom: 12px;">
            <span class="privilege-code-tag">${escapeHtml(c.code)}</span>
            <span style="font-size: 0.76rem; color: var(--fb-gold-muted);">${escapeHtml(c.ruleLabel)}</span>
          </div>
          <div class="font-mono-num" style="font-size: 2rem; font-weight: 700; margin-bottom: 6px;">${c.discountPercentage}% OFF</div>
          <h3 style="font-size: 1.15rem; margin-bottom: 6px;">${escapeHtml(c.title)}</h3>
          <p class="muted-text" style="font-size: 0.86rem;">${escapeHtml(c.description)}</p>
        </div>
        <button type="button" class="btn ${active ? 'btn-outline' : 'btn-gold'}" data-action="apply-coupon-quick" data-code="${escapeHtml(c.code)}">
          ${active ? '✓ Applied to cart' : `Apply ${escapeHtml(c.code)}`}
        </button>
      </div>
    `;
  }).join('');

  renderStudentVerifyWidget('offers-student-verify-mount', 'offers');
}

function renderAuth() {
  const user = getCurrentUser();
  const formsBox = document.getElementById('auth-forms-container');
  const dashBox = document.getElementById('member-dashboard');
  if (!formsBox || !dashBox) return;

  if (user) {
    formsBox.classList.add('hidden');
    dashBox.classList.remove('hidden');
    document.getElementById('member-name-heading').textContent = user.name;
    document.getElementById('member-email-sub').textContent =
      user.role === 'admin' ? `${user.email} · Administrator` : user.email;
    document.getElementById('member-open-admin-btn')?.classList.toggle('hidden', !isAdminAuthenticated());
    document.getElementById('member-points-bal').textContent = `${user.loyaltyPoints} pts`;
    document.getElementById('member-points-earned').textContent = `${user.pointsEarned} pts`;
    renderStudentVerifyWidget('member-student-verify-mount', 'member');

    const myOrders = state.orders.filter(
      (o) => (o.userEmail || o.customerEmail).toLowerCase() === user.email,
    );
    document.getElementById('member-orders-count').textContent = String(myOrders.length);
    const listEl = document.getElementById('member-orders-list');
    if (myOrders.length === 0) {
      listEl.innerHTML = `<p class="muted-text">You haven't placed an order yet. Points (1 pt per Rs. 10) are credited after order delivery.</p>`;
    } else {
      listEl.innerHTML = myOrders
        .map(
          (o) => `
        <div style="padding: 14px; border-radius: 12px; background: var(--fb-bg); border: 1px solid var(--fb-border); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 10px;">
          <div>
            <div class="font-mono-num gold-text" style="font-size: 0.82rem; font-weight: 700;">${escapeHtml(o.id)} · ${escapeHtml(o.orderStatus)}</div>
            <div style="font-size: 0.86rem;">${o.items.map((i) => `${i.quantity}× ${escapeHtml(i.name)}`).join(', ')}</div>
            <div style="font-size: 0.74rem; color: var(--fb-muted); margin-top: 2px;">+${o.pointsEarned} pts (${o.pointsAwarded ? 'Credited' : 'Added on delivery'})</div>
          </div>
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <span class="font-mono-num gold-text">${formatRupees(o.totalAmount)}</span>
            ${
              o.orderStatus === 'Delivered' && !o.reviewSubmitted
                ? `<button type="button" class="btn btn-outline btn-sm" data-action="rate-order" data-order-id="${escapeHtml(o.id)}">★ Rate</button>`
                : ''
            }
            <button type="button" class="btn btn-outline btn-sm" data-action="track-id" data-order-id="${escapeHtml(o.id)}">Track</button>
            <button type="button" class="btn btn-gold btn-sm" data-action="repeat-order" data-order-id="${escapeHtml(o.id)}">Reorder</button>
          </div>
        </div>
      `,
        )
        .join('');
    }
    return;
  }

  formsBox.classList.remove('hidden');
  dashBox.classList.add('hidden');
  const isSignup = state.authMode === 'signup';
  document.getElementById('tab-login-mode').classList.toggle('active', !isSignup);
  document.getElementById('tab-signup-mode').classList.toggle('active', isSignup);
  document.getElementById('signup-name-group').classList.toggle('hidden', !isSignup);
  document.getElementById('signup-confirm-group').classList.toggle('hidden', !isSignup);
  document.getElementById('signup-student-section').classList.toggle('hidden', !isSignup);
  document.getElementById('password-rules-checklist').classList.toggle('hidden', !isSignup);
  document.getElementById('auth-submit-btn').textContent = isSignup
    ? 'Create OHO COFFE CO. Account'
    : 'Sign In to Account';
  if (isSignup) {
    renderStudentVerifyWidget('signup-student-verify-mount', 'signup');
  }
}

function renderCheckoutReminder() {
  const reminderEl = document.getElementById('checkout-coupon-reminder');
  const verifyMount = document.getElementById('checkout-student-verify-mount');
  if (!reminderEl) return;

  const phone = getActiveCheckoutPhone();
  const phoneReady = /^03[0-9]{9}$/.test(String(phone || '').trim());
  const usedFirst = phoneReady && hasPhoneUsedFirstOrder(phone);
  const stuVerified = isStudentVerified();

  if (state.appliedCoupon) {
    reminderEl.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
        <span>✓ Coupon <strong class="font-mono-num gold-text">${escapeHtml(state.appliedCoupon.code)}</strong> (${state.appliedCoupon.discountPercentage}% off) applied.</span>
        <button type="button" class="btn btn-outline btn-sm" data-action="remove-coupon" style="padding: 4px 10px; font-size: 0.72rem;">Remove</button>
      </div>
    `;
  } else if (phoneReady && !usedFirst) {
    reminderEl.innerHTML = `
      <div><strong>Coupon Reminder:</strong> This phone qualifies for <strong>20% off your first order</strong>!</div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button type="button" class="btn btn-gold btn-sm" data-action="apply-coupon-quick" data-code="FIRST20">Apply FIRST20 (20% Off)</button>
        ${
          stuVerified
            ? `<button type="button" class="btn btn-outline btn-sm" data-action="apply-coupon-quick" data-code="STUDENT10">Apply STUDENT10 (10%)</button>`
            : `<button type="button" class="btn btn-outline btn-sm" data-action="toggle-checkout-student">Verify Student (10%)</button>`
        }
      </div>
    `;
  } else if (phoneReady && usedFirst) {
    reminderEl.innerHTML = stuVerified
      ? `
        <div>First-order discount already used on this account or phone. As a verified student, save <strong>10% on every order</strong>!</div>
        <div><button type="button" class="btn btn-gold btn-sm" data-action="apply-coupon-quick" data-code="STUDENT10">Apply STUDENT10 (10% Off)</button></div>
      `
      : `
        <div>First-order discount already used on this account or phone. University student? Verify your <strong>.edu</strong> email with OTP for <strong>10% off every order</strong>.</div>
        <div><button type="button" class="btn btn-gold btn-sm" data-action="toggle-checkout-student">Verify Student Status</button></div>
      `;
  } else {
    reminderEl.innerHTML = `
      <div><strong>Don't miss your discount:</strong> First order on a phone gets <strong>20% off (FIRST20)</strong>, or verified students get <strong>10% off every order (STUDENT10)</strong>.</div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button type="button" class="btn btn-gold btn-sm" data-action="apply-coupon-quick" data-code="FIRST20">Apply FIRST20</button>
        ${
          stuVerified
            ? `<button type="button" class="btn btn-outline btn-sm" data-action="apply-coupon-quick" data-code="STUDENT10">Apply STUDENT10</button>`
            : `<button type="button" class="btn btn-outline btn-sm" data-action="toggle-checkout-student">Verify Student Email</button>`
        }
      </div>
    `;
  }

  if (verifyMount) {
    verifyMount.classList.toggle('hidden', !state.showCheckoutStudentVerify);
    if (state.showCheckoutStudentVerify) {
      renderStudentVerifyWidget('checkout-student-verify-mount', 'checkout');
    }
  }
}

// Local simulation only. These unnamed fields never enter the order or delivery draft.
const demoCard = document.getElementById('demo-card');
const demoCardError = document.getElementById('demo-card-error');
const demoFields = Array.from(demoCard.querySelectorAll('input'));

function setDemoFields(fill) {
  for (const field of demoFields) {
    field.value = fill ? field.placeholder : '';
    field.removeAttribute('aria-invalid');
  }
  demoCardError.textContent = '';
}

document.getElementById('fill-demo-card').addEventListener('click', () => setDemoFields(true));
for (const field of demoFields) {
  field.setAttribute('aria-describedby', 'demo-card-error');
  field.addEventListener('input', () => {
    const sample = field.placeholder;
    let value = field.value;
    if (field.id === 'demo-number') {
      value = value.replace(/[\s-]/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');
    } else if (field.id === 'demo-expiry') {
      value = value.replace('/', '').replace(/^(\d{2})(?=\d)/, '$1/');
    }
    // Reject non-sample input immediately, including pasted or autofilled values.
    if (!sample.toLowerCase().startsWith(value.toLowerCase())) {
      field.value = '';
      field.setAttribute('aria-invalid', 'true');
      demoCardError.textContent = 'Only the test details shown here are accepted. Choose “Fill test card” to use them.';
      return;
    }
    field.value = sample.slice(0, value.length);
    field.removeAttribute('aria-invalid');
    if (!demoCard.querySelector('[aria-invalid="true"]')) demoCardError.textContent = '';
  });
}

function validateDemoCard() {
  const incomplete = demoFields.filter((field) => field.value !== field.placeholder);
  for (const field of incomplete) field.setAttribute('aria-invalid', 'true');
  demoCardError.textContent = incomplete.length ? 'Complete the highlighted test details or choose “Fill test card”.' : '';
  return incomplete[0];
}

function renderCheckout() {
  const emptyEl = document.getElementById('checkout-empty');
  const formWrap = document.getElementById('checkout-form-wrapper');
  const confEl = document.getElementById('checkout-confirmation');
  const online = state.paymentMethod === 'ONLINE';
  const showCard = online && state.activeView === 'checkout' && state.cart.length > 0 && !state.lastConfirmedOrderId;
  if (!showCard && !demoCard.hidden) setDemoFields(false);
  demoCard.hidden = demoCard.disabled = !showCard;

  if (state.lastConfirmedOrderId) {
    emptyEl.classList.add('hidden');
    formWrap.classList.add('hidden');
    confEl.classList.remove('hidden');
    const ord = state.orders.find((o) => o.id === state.lastConfirmedOrderId);
    if (ord) {
      document.getElementById('conf-heading').textContent = `Thank You, ${ord.customerName}`;
      document.getElementById('conf-sub').textContent = ord.paymentMethod === 'ONLINE'
        ? `Order ${ord.id} was placed using a test card. No money was charged. We will call ${ord.delivery.phone} shortly — your order is confirmed once that call is complete.`
        : `Order ${ord.id} has been placed. We will call ${ord.delivery.phone} shortly — your order is confirmed once that call is complete. Please pay on delivery.`;
      document.getElementById('conf-receipt').innerHTML = `
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;"><span>Order ID</span><strong class="font-mono-num gold-text">${escapeHtml(ord.id)}</strong></div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;"><span>Payment</span><span>${ord.paymentMethod === 'COD' ? 'Cash on Delivery (16% Tax)' : 'Demo card (8% Tax)'}</span></div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 10px;"><span>Delivery Address</span><span>${escapeHtml(ord.delivery.address)}, ${escapeHtml(ord.delivery.city)}</span></div>
        <div style="border-top: 1px solid var(--fb-border); padding-top: 10px; margin-bottom: 10px;">
          ${ord.items.map((i) => `<div style="display: flex; justify-content: space-between; margin-bottom: 4px;"><span>${i.quantity}× ${escapeHtml(i.name)}${i.isFood ? '' : ` (${escapeHtml(i.customization.size)})`}</span><span class="font-mono-num">${formatRupees(i.lineTotal)}</span></div>`).join('')}
        </div>
        ${ord.loyaltyDiscount > 0 ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: var(--fb-gold);"><span>Loyalty Points Used (${ord.loyaltyPointsUsed || ord.loyaltyDiscount * 100} pts)</span><span class="font-mono-num">-${formatRupees(ord.loyaltyDiscount)}</span></div>` : ''}
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 0.8rem; color: var(--fb-muted);">
          <span>Loyalty Reward</span><span>+${ord.pointsEarned} pts (${ord.pointsAwarded ? 'Credited' : 'Credited upon delivery'})</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-weight: 700; border-top: 1px solid var(--fb-border); padding-top: 10px;">
          <span>Order total</span><span class="font-mono-num gold-text">${formatRupees(ord.totalAmount)}</span>
        </div>
      `;
    }
    return;
  }

  confEl.classList.add('hidden');
  if (state.cart.length === 0) {
    emptyEl.classList.remove('hidden');
    formWrap.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  formWrap.classList.remove('hidden');

  if (state.appliedCoupon?.code === 'FIRST20' && hasUserPlacedOrder()) {
    state.appliedCoupon = null;
    persistAll();
    showToast('error', 'FIRST20 removed: this account has already placed an order.');
  }

  // Pre-fill draft (phone always starts with 03)
  const user = getCurrentUser();
  // Details saved on the signed-in account come first, then the last draft on this device.
  const acct = user?.role === 'customer' ? user : null;
  const savedPhone = acct?.phone || state.deliveryDraft.phone || '';
  const initialPhone = savedPhone ? sanitizePakistaniPhoneInput(savedPhone) : '03';
  const fields = {
    'del-name': acct?.name || state.deliveryDraft.fullName || '',
    'del-phone': initialPhone,
    'del-email': acct?.email || state.deliveryDraft.email || '',
    'del-address': acct?.address || state.deliveryDraft.address || '',
    'del-city': acct?.city || state.deliveryDraft.city || '',
    'del-postal': acct?.postalCode || state.deliveryDraft.postalCode || '',
  };
  for (const [id, val] of Object.entries(fields)) {
    const input = document.getElementById(id);
    if (input) {
      if (id === 'del-phone') {
        if (!input.value || !input.value.startsWith('03')) {
          input.value = val || '03';
        }
      } else if (!input.value && val) {
        input.value = val;
      }
    }
  }

  for (const [id, selected] of [['pay-online-btn', online], ['pay-cod-btn', !online]]) {
    const button = document.getElementById(id);
    button.classList.toggle('soft-selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }

  const listEl = document.getElementById('checkout-items-list');
  listEl.innerHTML = state.cart
    .map((item) => {
      const prod = state.products.find((p) => p.id === item.productId);
      const maxStock = prod ? prod.stock : 0;
      const atMax = getProductQtyInCart(item.productId) >= maxStock;
      const isFood = Boolean(item.isFood || item.customization?.isFood);
      return `
    <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 1px solid var(--fb-border); padding-bottom: 8px; font-size: 0.84rem;">
      <div style="flex: 1; min-width: 0;">
        <div style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(item.name)}</div>
        <div style="font-size: 0.72rem; color: var(--fb-muted);">${isFood ? 'Freshly Baked' : `${escapeHtml(item.customization.size)} · ${escapeHtml(item.customization.milkType)}`}</div>
      </div>
      <div class="qty-stepper" style="padding: 2px;">
        <button type="button" class="qty-btn" style="width: 24px; height: 24px;" data-action="cart-minus" data-cart-id="${escapeHtml(item.cartItemId)}">-</button>
        <span class="qty-val" style="font-size: 0.75rem;">${item.quantity}</span>
        <button type="button" class="qty-btn plus" style="width: 24px; height: 24px;" data-action="cart-plus" data-cart-id="${escapeHtml(item.cartItemId)}" ${atMax ? 'disabled title="Stock limit reached"' : ''}>+</button>
      </div>
      <span class="font-mono-num gold-text">${formatRupees(item.unitPrice * item.quantity)}</span>
    </div>
  `;
    })
    .join('');

  const totals = getCartTotals(state.paymentMethod);
  const coLoyBtn = document.getElementById('checkout-loyalty-toggle');
  if (coLoyBtn) {
    if (user) {
      coLoyBtn.classList.remove('hidden');
      if (user.loyaltyPoints >= 100) {
        coLoyBtn.disabled = false;
        coLoyBtn.style.opacity = '1';
        coLoyBtn.classList.toggle('soft-selected', state.redeemPoints);
        document.getElementById('checkout-loyalty-label').textContent = `Use Loyalty Points (${user.loyaltyPoints} pts)`;
        document.getElementById('checkout-loyalty-val').textContent = state.redeemPoints
          ? `-${formatRupees(totals.loyaltyDiscount)} (-${totals.loyaltyPointsUsed} pts)`
          : 'Apply (100 pts = Rs. 1)';
      } else {
        coLoyBtn.disabled = true;
        coLoyBtn.style.opacity = '0.72';
        coLoyBtn.classList.remove('soft-selected');
        document.getElementById('checkout-loyalty-label').textContent = `Loyalty Balance: ${user.loyaltyPoints} pts`;
        document.getElementById('checkout-loyalty-val').textContent = 'Need 100 pts';
      }
    } else {
      coLoyBtn.classList.add('hidden');
    }
  }
  document.getElementById('co-subtotal').textContent = formatRupees(totals.subtotal);
  document.getElementById('co-coupon-row').classList.toggle('hidden', totals.couponDiscount <= 0);
  document.getElementById('co-coupon-disc').textContent = `-${formatRupees(totals.couponDiscount)}`;
  document.getElementById('co-loyalty-row').classList.toggle('hidden', totals.loyaltyDiscount <= 0);
  document.getElementById('co-loyalty-disc').textContent = `-${formatRupees(totals.loyaltyDiscount)}`;
  document.getElementById('co-tax-label').textContent =
    state.paymentMethod === 'COD' ? 'Tax (16% COD)' : 'Tax (8% Online)';
  document.getElementById('co-tax-amt').textContent = formatRupees(totals.taxAmount);
  document.getElementById('co-delivery-amt').textContent =
    totals.deliveryCharge === 0 ? 'Free' : formatRupees(totals.deliveryCharge);
  document.getElementById('co-final-total').textContent = formatRupees(totals.finalTotal);
  document.getElementById('place-order-btn').textContent =
    `${online ? 'Place order with test card' : 'Place COD order'} · ${formatRupees(totals.finalTotal)}`;
  renderCheckoutReminder();
}

function renderTrack(targetId = null, skipRemoteFetch = false) {
  const input = document.getElementById('track-input');
  const id = (targetId || input?.value || state.orders[0]?.id || 'OHO-1042').trim().toUpperCase();
  if (input) input.value = id;

  const quickEl = document.getElementById('track-quick-ids');
  if (quickEl) {
    quickEl.innerHTML = state.orders
      .slice(0, 5)
      .map(
        (o) =>
          `<button type="button" class="filter-tab font-mono-num" data-action="track-id" data-order-id="${escapeHtml(o.id)}">${escapeHtml(o.id)}</button>`,
      )
      .join('');
  }

  const resEl = document.getElementById('track-result-container');
  const order = state.orders.find((o) => o.id.toUpperCase() === id);
  if (!order) {
    if (state.apiOnline && !skipRemoteFetch && id) {
      resEl.innerHTML = `<div class="surface-card muted-text">Looking up order ${escapeHtml(id)}...</div>`;
      apiFetch(`/orders/track/${encodeURIComponent(id)}`)
        .then((ord) => {
          state.orders.unshift(ord);
          renderTrack(id, true);
        })
        .catch(() => renderTrack(id, true));
      return;
    }
    resEl.innerHTML = `<div class="surface-card" style="color: var(--fb-error);">No order found with ID "${escapeHtml(id)}".</div>`;
    return;
  }

  const stages = ['Pending', 'Confirmed', 'Brewing', 'Out for Delivery', 'Delivered'];
  const stageIdx = stages.indexOf(order.orderStatus);

  resEl.innerHTML = `
    <div class="surface-card" style="display: flex; flex-direction: column; gap: 22px;">
      <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;">
        <div>
          <div class="font-mono-num gold-text" style="font-size: 0.82rem;">Order ${escapeHtml(order.id)} · ${new Date(order.createdAt).toLocaleString()}</div>
          <h2 style="font-size: 1.7rem;">${escapeHtml(order.orderStatus)}</h2>
          ${order.orderStatus === 'Pending' ? '<p class="muted-text" style="margin-top: 4px;">Order received. We will call you to confirm it.</p>' : ''}
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          ${
            order.orderStatus === 'Delivered' && !order.reviewSubmitted
              ? `<button type="button" class="btn btn-gold btn-sm" data-action="rate-order" data-order-id="${escapeHtml(order.id)}">★ Rate Order</button>`
              : ''
          }
          <button type="button" class="btn btn-outline btn-sm" data-action="repeat-order" data-order-id="${escapeHtml(order.id)}">↻ Repeat This Order</button>
        </div>
      </div>
      <div class="track-steps">
        ${stages
          .map(
            (st, idx) => `
          <div class="track-step ${idx <= stageIdx ? 'reached' : ''}">
            <div style="font-weight: 600; font-size: 0.9rem; margin-bottom: 4px;">${idx + 1}. ${st}</div>
            <div style="font-size: 0.74rem; opacity: 0.85;">${idx < stageIdx || stageIdx === stages.length - 1 ? 'Complete' : idx === stageIdx ? 'Current step' : 'Upcoming'}</div>
          </div>
        `,
          )
          .join('')}
      </div>
      <div class="grid-2">
        <div>
          <h3 style="margin-bottom: 10px;">Crafted Items</h3>
          ${order.items.map((i) => `<div style="display: flex; justify-content: space-between; font-size: 0.86rem; margin-bottom: 6px;"><span>${i.quantity}× ${escapeHtml(i.name)}${i.isFood ? '' : ` (${escapeHtml(i.customization.size)})`}</span><span class="font-mono-num gold-text">${formatRupees(i.lineTotal)}</span></div>`).join('')}
        </div>
        <div style="background: var(--fb-bg); padding: 16px; border-radius: 12px; border: 1px solid var(--fb-border); font-size: 0.86rem;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 6px;"><span>Payment</span><span>${order.paymentMethod === 'ONLINE' && order.paymentStatus === 'Pending' ? 'Demo card · No charge' : `${order.paymentMethod} (${order.paymentStatus})`}</span></div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 6px;"><span>Tax (${Math.round(order.taxRate * 100)}%)</span><span class="font-mono-num">${formatRupees(order.taxAmount)}</span></div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 6px;"><span>Loyalty Points</span><span>+${order.pointsEarned} pts (${order.pointsAwarded ? 'Credited' : 'Updated on delivery'})</span></div>
          <div style="display: flex; justify-content: space-between; font-weight: 700; padding-top: 8px; border-top: 1px solid var(--fb-border);"><span>Order total</span><span class="font-mono-num gold-text">${formatRupees(order.totalAmount)}</span></div>
        </div>
      </div>
    </div>
  `;
}

const adminView = window.createAdminView(escapeHtml);

function renderAdmin() {
  adminView.render(state, isAdminAuthenticated(), getCurrentUser());
}

function renderAll() {
  renderNavbar();
  renderHome();
  renderMenu();
  renderCustomizer();
  renderCartDrawer();
  renderOffers();
  renderAuth();
  renderCheckout();
  renderReviews();
  if (state.activeView === 'track') renderTrack();
  if (state.activeView === 'admin') renderAdmin();
  checkPendingDeliveryReview();
}

// ==================== GLOBAL EVENT LISTENERS ====================
document.addEventListener('click', (e) => {
  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) {
    if (navBtn.dataset.nav === 'checkout') {
      state.lastConfirmedOrderId = null;
    }
    navigateTo(navBtn.dataset.nav);
    return;
  }

  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;
    const id = actionEl.dataset.id;
    const cartId = actionEl.dataset.cartId;

    if (action === 'add-cart') {
      const prod = state.products.find((p) => p.id === id);
      addToCart(prod);
    } else if (action === 'spot-plus') {
      updateProductQtyOnSpot(id, 1);
    } else if (action === 'spot-minus') {
      updateProductQtyOnSpot(id, -1);
    } else if (action === 'cart-plus') {
      updateCartItemQty(cartId, 1);
    } else if (action === 'cart-minus') {
      updateCartItemQty(cartId, -1);
    } else if (action === 'remove-cart') {
      removeCartItem(cartId);
    } else if (action === 'wishlist') {
      const idx = state.wishlist.indexOf(id);
      if (idx === -1) {
        state.wishlist.push(id);
        showToast('success', 'Saved to your wishlist.');
      } else {
        state.wishlist.splice(idx, 1);
        showToast('success', 'Removed from your wishlist.');
      }
      persistAll();
      renderAll();
      if (state.apiOnline && isCustomerSignedIn()) {
        apiFetch('/wishlist/toggle', {
          method: 'POST',
          body: JSON.stringify({ productId: id }),
        })
          .then((res) => {
            if (Array.isArray(res.wishlist)) {
              state.wishlist = res.wishlist;
              persistAll();
              renderAll();
            }
          })
          .catch(() => {});
      }
    } else if (action === 'customize') {
      state.customizer.productId = id;
      navigateTo('customize');
    } else if (action === 'apply-coupon-quick') {
      const codeToApply = actionEl.dataset.code;
      applyCouponCode(codeToApply).then((res) => {
        showToast(res.ok ? 'success' : 'error', res.message);
        if (res.ok && state.cart.length > 0 && state.activeView !== 'checkout') {
          openCart();
        } else if (!res.ok && res.needsPhone) {
          if (state.activeView === 'checkout') {
            const errPhoneEl = document.getElementById('err-del-phone');
            if (errPhoneEl) errPhoneEl.textContent = res.message;
            document.getElementById('del-phone')?.focus();
          } else if (state.cart.length > 0) {
            openCart();
            const cartCodeInp = document.getElementById('cart-coupon-input');
            if (cartCodeInp && !cartCodeInp.value) cartCodeInp.value = codeToApply;
            const fb = document.getElementById('cart-coupon-feedback');
            if (fb) {
              fb.dataset.hasError = '1';
              fb.style.color = 'var(--fb-error)';
              fb.textContent = res.message;
            }
            document.getElementById('cart-coupon-phone')?.focus();
          }
        }
      });
    } else if (action === 'remove-coupon') {
      state.appliedCoupon = null;
      const cartPhoneInp = document.getElementById('cart-coupon-phone');
  if (cartPhoneInp && document.activeElement !== cartPhoneInp) {
    const activeUser = getCurrentUser();
    const acctPhone = activeUser?.role === 'customer' ? activeUser.phone : '';
    const saved =
      state.deliveryDraft.phone && state.deliveryDraft.phone.length > 2
        ? state.deliveryDraft.phone
        : acctPhone || state.deliveryDraft.phone || '';
    const sanitized = saved ? sanitizePakistaniPhoneInput(saved) : '03';
    cartPhoneInp.value = sanitized.startsWith('03') ? sanitized : '03';
  }

  const cartFb = document.getElementById('cart-coupon-feedback');
      if (cartFb) delete cartFb.dataset.hasError;
      persistAll();
      renderAll();
      showToast('success', 'Coupon removed.');
    } else if (action === 'toggle-checkout-student') {
      state.showCheckoutStudentVerify = !state.showCheckoutStudentVerify;
      renderCheckoutReminder();
    } else if (action === 'track-id') {
      const oid = actionEl.dataset.orderId;
      navigateTo('track');
      renderTrack(oid);
    } else if (action === 'rate-order') {
      const oid = actionEl.dataset.orderId;
      const ord = state.orders.find((o) => o.id === oid);
      if (ord) openReviewModal(ord);
    } else if (action === 'repeat-order') {
      const oid = actionEl.dataset.orderId;
      const ord = state.orders.find((o) => o.id === oid);
      if (ord) {
        let addedAny = false;
        let partialOrSkipped = false;
        for (const item of ord.items) {
          const p = state.products.find((pr) => pr.id === item.productId);
          if (!p) continue;
          const rem = getRemainingStock(p.id);
          const qtyToUse = Math.min(item.quantity, rem);
          if (qtyToUse > 0 && addToCart(p, item.customization, qtyToUse, true)) {
            addedAny = true;
            if (qtyToUse < item.quantity) partialOrSkipped = true;
          } else {
            partialOrSkipped = true;
          }
        }
        if (addedAny) {
          showToast(
            partialOrSkipped ? 'error' : 'success',
            partialOrSkipped
              ? 'Added available stock from your previous order (some items hit stock limit).'
              : `Repeated order ${ord.id} to your bag.`,
          );
          openCart();
        } else {
          showToast('error', 'Items from this order are out of stock or already at max stock in cart.');
        }
      }
    }
    return;
  }

  // Password eye show/hide toggle
  const eyeBtn = e.target.closest('[data-toggle-pass]');
  if (eyeBtn) {
    const targetInput = document.getElementById(eyeBtn.dataset.togglePass);
    if (targetInput) {
      const isHidden = targetInput.type === 'password';
      targetInput.type = isHidden ? 'text' : 'password';
      eyeBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
      eyeBtn.innerHTML = isHidden
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
    }
    return;
  }

  // Student Email OTP Send
  const sendOtpBtn = e.target.closest('[data-stu-send-otp]');
  if (sendOtpBtn) {
    const ctx = sendOtpBtn.dataset.stuSendOtp;
    const emailInp = document.querySelector(`[data-stu-email-input="${ctx}"]`);
    const uniEmail = String(emailInp?.value || '').trim().toLowerCase();
    const err = validateUniversityEmail(uniEmail);
    if (err) {
      state.pendingOtp = { uniEmail, code: null, error: err };
      renderAll();
      return;
    }
    if (state.apiOnline) {
      apiFetch('/auth/student-otp/send', {
        method: 'POST',
        body: JSON.stringify({ uniEmail }),
      })
        .then((res) => {
          state.pendingOtp = {
            uniEmail: res.uniEmail,
            code: res.code,
            expiresAt: res.expiresAt,
            error: '',
          };
          renderAll();
          showToast('success', `Verification OTP sent to ${uniEmail}.`);
        })
        .catch((apiErr) => {
          state.pendingOtp = { uniEmail, code: null, error: apiErr.message };
          renderAll();
        });
      return;
    }
    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    state.pendingOtp = {
      uniEmail,
      code: otpCode,
      expiresAt: Date.now() + 5 * 60 * 1000,
      error: '',
    };
    renderAll();
    showToast('success', `Verification OTP sent to ${uniEmail}.`);
    return;
  }

  // Student OTP Verify
  const verifyOtpBtn = e.target.closest('[data-stu-verify-otp]');
  if (verifyOtpBtn) {
    const ctx = verifyOtpBtn.dataset.stuVerifyOtp;
    const otpInp = document.querySelector(`[data-stu-otp-input="${ctx}"]`);
    const entered = String(otpInp?.value || '').trim();
    if (!state.pendingOtp?.code) {
      state.pendingOtp = { ...(state.pendingOtp || {}), error: 'Please click Send OTP first.' };
      renderAll();
      return;
    }
    if (state.apiOnline) {
      apiFetch('/auth/student-otp/verify', {
        method: 'POST',
        body: JSON.stringify({ uniEmail: state.pendingOtp.uniEmail, code: entered }),
      })
        .then(() => {
          state.verifiedStudent = {
            uniEmail: state.pendingOtp.uniEmail,
            verifiedAt: new Date().toISOString(),
          };
          const user = getCurrentUser();
          if (user) {
            user.isVerifiedStudent = true;
            user.uniEmail = state.pendingOtp.uniEmail;
          }
          state.pendingOtp = null;
          state.showCheckoutStudentVerify = false;
          if (ctx === 'checkout' || ctx === 'offers') {
            const stuCoupon = state.coupons.find((c) => c.code === 'STUDENT10');
            if (stuCoupon) state.appliedCoupon = stuCoupon;
          }
          persistAll();
          renderAll();
          showToast('success', 'Student status verified! 10% off unlocked on every order.');
        })
        .catch((apiErr) => {
          state.pendingOtp = { ...state.pendingOtp, error: apiErr.message };
          renderAll();
        });
      return;
    }
    if (Date.now() > state.pendingOtp.expiresAt) {
      state.pendingOtp = { ...state.pendingOtp, error: 'OTP expired. Please request a new OTP.' };
      renderAll();
      return;
    }
    if (entered !== state.pendingOtp.code) {
      state.pendingOtp = { ...state.pendingOtp, error: 'Incorrect OTP code. Please check and try again.' };
      renderAll();
      return;
    }

    state.verifiedStudent = {
      uniEmail: state.pendingOtp.uniEmail,
      verifiedAt: new Date().toISOString(),
    };
    const user = getCurrentUser();
    if (user) {
      user.isVerifiedStudent = true;
      user.uniEmail = state.pendingOtp.uniEmail;
    }
    state.pendingOtp = null;
    state.showCheckoutStudentVerify = false;
    if (ctx === 'checkout' || ctx === 'offers') {
      const stuCoupon = state.coupons.find((c) => c.code === 'STUDENT10');
      if (stuCoupon) state.appliedCoupon = stuCoupon;
    }
    persistAll();
    renderAll();
    showToast('success', 'Student status verified! 10% off unlocked on every order.');
    return;
  }

  // Menu filter tabs
  const filterTab = e.target.closest('#menu-filter-bar .filter-tab');
  if (filterTab) {
    state.menuFilter = filterTab.dataset.filter;
    renderMenu();
    return;
  }
  if (e.target.id === 'reset-menu-filters') {
    state.menuFilter = 'All';
    state.menuSearch = '';
    const sInput = document.getElementById('menu-search-input');
    if (sInput) sInput.value = '';
    renderMenu();
    return;
  }

  // Customizer buttons
  const szBtn = e.target.closest('[data-cust-size]');
  if (szBtn) {
    state.customizer.size = szBtn.dataset.custSize;
    renderCustomizer();
    return;
  }
  const tmpBtn = e.target.closest('[data-cust-temp]');
  if (tmpBtn) {
    state.customizer.temperature = tmpBtn.dataset.custTemp;
    renderCustomizer();
    return;
  }
  const mlkBtn = e.target.closest('[data-cust-milk]');
  if (mlkBtn) {
    state.customizer.milkType = mlkBtn.dataset.custMilk;
    renderCustomizer();
    return;
  }
  const sugBtn = e.target.closest('[data-cust-sugar]');
  if (sugBtn) {
    state.customizer.sugarLevel = sugBtn.dataset.custSugar;
    renderCustomizer();
    return;
  }
  const topBtn = e.target.closest('[data-cust-topping]');
  if (topBtn) {
    const name = topBtn.dataset.custTopping;
    const idx = state.customizer.toppings.indexOf(name);
    if (idx === -1) state.customizer.toppings.push(name);
    else state.customizer.toppings.splice(idx, 1);
    renderCustomizer();
    return;
  }

  // Admin tabs & actions (strictly guarded by role-based auth)
  const admTab = e.target.closest('[data-admin-tab]');
  if (admTab) {
    if (!isAdminAuthenticated()) {
      showToast('error', 'Unauthorized: Administrator access required.');
      return;
    }
    state.adminTab = admTab.dataset.adminTab;
    if (state.adminTab === 'orders' && (admTab.dataset.status || admTab.dataset.order)) {
      state.adminOrderFilter = admTab.dataset.status || 'All';
      state.adminOrderSearch = admTab.dataset.order || '';
    }
    if (state.adminTab === 'products' && !admTab.closest('#admin-tabs')) {
      state.adminProductFilter = 'All';
      state.adminProductSearch = '';
    }
    renderAdmin();
    window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  const admOrdFilter = e.target.closest('[data-adm-order-filter]');
  if (admOrdFilter) {
    if (!isAdminAuthenticated()) return;
    state.adminOrderFilter = admOrdFilter.dataset.admOrderFilter;
    renderAdmin();
    return;
  }
  const admProdFilter = e.target.closest('[data-adm-prod-filter]');
  if (admProdFilter) {
    if (!isAdminAuthenticated()) return;
    state.adminProductFilter = admProdFilter.dataset.admProdFilter;
    renderAdmin();
    return;
  }
  const restockProd = e.target.closest('[data-admin-restock-prod]');
  if (restockProd) {
    if (!isAdminAuthenticated()) {
      showToast('error', 'Unauthorized: Administrator access required.');
      return;
    }
    const prodId = restockProd.dataset.adminRestockProd;
    if (state.apiOnline && state.authToken) {
      apiFetch(`/admin/products/${encodeURIComponent(prodId)}/restock`, { method: 'PATCH' })
        .then((updated) => {
          const idx = state.products.findIndex((pr) => pr.id === updated.id);
          if (idx !== -1) state.products[idx] = updated;
          persistAll();
          renderAll();
          showToast('success', `${updated.name} restocked (+20 ${updated.isFood ? 'pcs' : 'cups'}).`);
        })
        .catch((err) => showToast('error', err.message));
      return;
    }
    const p = state.products.find((pr) => pr.id === prodId);
    if (p) {
      p.stock += 20;
      persistAll();
      renderAll();
      showToast('success', `${p.name} restocked (+20 ${p.isFood ? 'pcs' : 'cups'}).`);
    }
    return;
  }
  const delProd = e.target.closest('[data-admin-del-prod]');
  if (delProd) {
    if (!isAdminAuthenticated()) {
      showToast('error', 'Unauthorized: Administrator access required.');
      return;
    }
    const prodId = delProd.dataset.adminDelProd;
    const product = state.products.find((p) => p.id === prodId);
    if (!product || !window.confirm(`Remove ${product.name} from the menu?`)) return;
    if (state.apiOnline && state.authToken) {
      apiFetch(`/admin/products/${encodeURIComponent(prodId)}`, { method: 'DELETE' })
        .then(() => {
          state.products = state.products.filter((pr) => pr.id !== prodId);
          persistAll();
          renderAll();
          showToast('success', 'Item removed from menu.');
        })
        .catch((err) => showToast('error', err.message));
      return;
    }
    state.products = state.products.filter((pr) => pr.id !== prodId);
    persistAll();
    renderAll();
    showToast('success', 'Item removed from menu.');
    return;
  }
  const restockMat = e.target.closest('[data-admin-restock-mat]');
  if (restockMat) {
    if (!isAdminAuthenticated()) {
      showToast('error', 'Unauthorized: Administrator access required.');
      return;
    }
    const matId = restockMat.dataset.adminRestockMat;
    if (state.apiOnline && state.authToken) {
      apiFetch(`/admin/materials/${encodeURIComponent(matId)}/restock`, { method: 'PATCH' })
        .then((updated) => {
          const idx = state.materials.findIndex((mt) => mt.id === updated.id);
          if (idx !== -1) state.materials[idx] = updated;
          persistAll();
          renderAdmin();
          showToast('success', `${updated.name} restocked (+10 ${updated.unit}).`);
        })
        .catch((err) => showToast('error', err.message));
      return;
    }
    const m = state.materials.find((mt) => mt.id === matId);
    if (m) {
      m.quantity = Number((m.quantity + 10).toFixed(2));
      persistAll();
      renderAdmin();
      showToast('success', `${m.name} restocked (+10 ${m.unit}).`);
    }
    return;
  }

  if (e.target.id === 'empty-cart-explore') {
    closeCart();
    navigateTo('menu');
  }
});

// Delegated input events (Admin live search)
document.addEventListener('input', (e) => {
  if (e.target.id === 'adm-order-search' || e.target.id === 'adm-prod-search') {
    if (!isAdminAuthenticated()) return;
    const targetId = e.target.id;
    const pos = e.target.selectionStart ?? e.target.value.length;
    if (targetId === 'adm-order-search') state.adminOrderSearch = e.target.value;
    else state.adminProductSearch = e.target.value;
    renderAdmin();
    const reEl = document.getElementById(targetId);
    if (reEl) {
      reEl.focus();
      reEl.setSelectionRange(pos, pos);
    }
  }
});

// Change events (selects)
document.addEventListener('change', (e) => {
  if (e.target.id === 'cust-base-select') {
    state.customizer.productId = e.target.value;
    renderCustomizer();
  }
  const orderSel = e.target.closest('[data-admin-order-status]');
  if (orderSel) {
    if (!isAdminAuthenticated()) {
      showToast('error', 'Unauthorized: Administrator access required.');
      renderAdmin();
      return;
    }
    const orderId = orderSel.dataset.adminOrderStatus;
    const newStatus = orderSel.value;
    if (state.apiOnline && state.authToken) {
      apiFetch(`/admin/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ orderStatus: newStatus }),
      })
        .then(async (res) => {
          if (Array.isArray(res.products)) state.products = res.products;
          await fetchAdminDashboardFromServer();
          const msg = res.creditedUser
            ? ` (+${res.pointsEarned} loyalty pts credited to ${res.creditedUser})`
            : '';
          showToast('success', `Order ${orderId} updated to ${newStatus}.${msg}`);
        })
        .catch((err) => {
          showToast('error', err.message);
          renderAdmin();
        });
      return;
    }
    const ord = state.orders.find((o) => o.id === orderId);
    if (ord) {
      // Orders without the flag (seeded or older) already had their stock taken.
      const deducted = ord.stockDeducted !== false;
      if (newStatus !== 'Pending' && !deducted) {
        const short = ord.items.find((i) => {
          const p = state.products.find((pr) => pr.id === i.productId);
          return p && i.quantity > p.stock;
        });
        if (short) {
          showToast('error', `Cannot confirm ${ord.id}: not enough stock for ${short.name}. Restock first.`);
          renderAdmin();
          return;
        }
        for (const i of ord.items) {
          const p = state.products.find((pr) => pr.id === i.productId);
          if (p) p.stock = Math.max(0, p.stock - i.quantity);
        }
        ord.stockDeducted = true;
      } else if (newStatus === 'Pending' && deducted) {
        for (const i of ord.items) {
          const p = state.products.find((pr) => pr.id === i.productId);
          if (p) p.stock += i.quantity;
        }
        ord.stockDeducted = false;
      }
      ord.orderStatus = newStatus;
      let creditedMsg = '';
      if (ord.orderStatus === 'Delivered') {
        if (ord.paymentMethod === 'COD') ord.paymentStatus = 'Paid';
        if (!ord.pointsAwarded) {
          const ownerEmail = (ord.userEmail || ord.customerEmail || '').toLowerCase();
          const owner = state.users.find((u) => u.email === ownerEmail);
          if (owner && ord.pointsEarned > 0) {
            owner.loyaltyPoints += ord.pointsEarned;
            owner.pointsEarned += ord.pointsEarned;
            creditedMsg = ` (+${ord.pointsEarned} loyalty pts credited to ${owner.name})`;
          }
          ord.pointsAwarded = true;
        }
      }
      persistAll();
      renderAll();
      showToast('success', `Order ${ord.id} updated to ${ord.orderStatus}.${creditedMsg}`);
    }
  }
});

// The café gallery changes only on request; cart updates keep the selected image.
const heroSlides = document.querySelectorAll('.hero-slide');
document.querySelectorAll('[data-slide]').forEach((control) => {
  control.addEventListener('click', () => {
    const next = (state.heroSlideIndex + Number(control.dataset.slide) + heroSlides.length) % heroSlides.length;
    heroSlides[state.heroSlideIndex].hidden = true;
    heroSlides[next].hidden = false;
    state.heroSlideIndex = next;
    document.getElementById('hero-number').textContent = String(next + 1).padStart(2, '0');
    document.getElementById('hero-caption').textContent = heroSlides[next].dataset.caption;
  });
});

// Specific UI controls
function openHeaderLogin() {
  const user = getCurrentUser();
  if (user) {
    navigateTo(user.role === 'admin' ? 'admin' : 'auth');
    return;
  }
  // One login for everyone: administrator credentials open the admin portal automatically.
  state.authMode = 'login';
  navigateTo('auth');
}
document.getElementById('nav-auth-btn').addEventListener('click', openHeaderLogin);
document.getElementById('mobile-auth-btn').addEventListener('click', openHeaderLogin);
document.getElementById('close-login-choice').addEventListener('click', () => loginChoice.close());
loginChoice.addEventListener('click', (e) => {
  if (e.target === loginChoice) loginChoice.close();
  if (e.target.closest('[data-nav="auth"]')) state.authMode = 'login';
});
mobileToggle.addEventListener('click', () => setMobileMenu(!mobileDrawer.classList.contains('open')));
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (document.getElementById('cart-drawer').classList.contains('open')) {
    closeCart();
  } else if (mobileDrawer.classList.contains('open')) {
    setMobileMenu(false);
    mobileToggle.focus();
  }
});
document.getElementById('open-cart-btn')?.addEventListener('click', openCart);
document.getElementById('close-cart-btn')?.addEventListener('click', closeCart);
document.getElementById('cart-backdrop')?.addEventListener('click', closeCart);
document.getElementById('cart-checkout-btn')?.addEventListener('click', () => {
  closeCart();
  state.lastConfirmedOrderId = null;
  navigateTo('checkout');
});
function toggleLoyaltyRedemption() {
  const user = getCurrentUser();
  if (!user || user.loyaltyPoints < 100) return;
  state.redeemPoints = !state.redeemPoints;
  renderAll();
}
document.getElementById('cart-loyalty-toggle')?.addEventListener('click', toggleLoyaltyRedemption);
document.getElementById('checkout-loyalty-toggle')?.addEventListener('click', toggleLoyaltyRedemption);

document.getElementById('home-repeat-order-btn')?.addEventListener('click', () => {
  const ord = state.orders[0];
  if (!ord) return;
  let addedAny = false;
  let limited = false;
  for (const item of ord.items) {
    const p = state.products.find((pr) => pr.id === item.productId);
    if (!p) continue;
    const rem = getRemainingStock(p.id);
    const qtyToUse = Math.min(item.quantity, rem);
    if (qtyToUse > 0 && addToCart(p, item.customization, qtyToUse, true)) {
      addedAny = true;
      if (qtyToUse < item.quantity) limited = true;
    } else {
      limited = true;
    }
  }
  if (addedAny) {
    showToast(
      limited ? 'error' : 'success',
      limited
        ? 'Added available stock from your last order (stock limit reached on some items).'
        : `Repeated order ${ord.id} to your bag.`,
    );
    openCart();
  } else {
    showToast('error', 'Items from your last order are out of stock or already at max stock in cart.');
  }
});

document.getElementById('menu-search-input')?.addEventListener('input', (e) => {
  state.menuSearch = e.target.value;
  renderMenu();
});

document.getElementById('cust-extra-shot-btn')?.addEventListener('click', () => {
  state.customizer.extraShot = !state.customizer.extraShot;
  renderCustomizer();
});
document.getElementById('cust-qty-minus')?.addEventListener('click', () => {
  state.customizer.quantity = Math.max(1, state.customizer.quantity - 1);
  renderCustomizer();
});
document.getElementById('cust-qty-plus')?.addEventListener('click', () => {
  const prod =
    state.products.find((p) => p.id === state.customizer.productId) ||
    state.products.find((p) => !p.isFood);
  const rem = prod ? getRemainingStock(prod.id) : 0;
  if (state.customizer.quantity >= rem) {
    showToast('error', `Only ${rem} more ${prod?.name || 'item'} available to add.`);
    return;
  }
  state.customizer.quantity = Math.min(rem, state.customizer.quantity + 1);
  renderCustomizer();
});
document.getElementById('cust-qty-val')?.addEventListener('input', (e) => {
  const prod =
    state.products.find((p) => p.id === state.customizer.productId) ||
    state.products.find((p) => !p.isFood);
  if (!prod) return;
  const rem = getRemainingStock(prod.id);
  const raw = String(e.target.value || '').replace(/\D/g, '');
  if (!raw) {
    state.customizer.quantity = 1;
    const unit = calculateCustomUnitPrice(prod.price, state.customizer, false);
    document.getElementById('cust-live-price').textContent = formatRupees(unit);
    return;
  }
  let parsed = parseInt(raw, 10);
  if (isNaN(parsed) || parsed < 1) parsed = 1;
  if (rem <= 0) {
    e.target.value = '1';
    state.customizer.quantity = 1;
    showToast('error', `${prod.name} is currently out of stock or at max cart limit.`);
    renderCustomizer();
    return;
  }
  if (parsed > rem) {
    parsed = rem;
    e.target.value = String(rem);
    showToast('error', `Only ${rem} ${prod.name} available in stock — cannot exceed available stock.`);
  }
  state.customizer.quantity = parsed;
  const unit = calculateCustomUnitPrice(prod.price, state.customizer, false);
  document.getElementById('cust-live-price').textContent = formatRupees(unit * parsed);
  const plusBtn = document.getElementById('cust-qty-plus');
  const minusBtn = document.getElementById('cust-qty-minus');
  if (plusBtn) plusBtn.disabled = parsed >= rem;
  if (minusBtn) minusBtn.disabled = parsed <= 1;
});
document.getElementById('cust-qty-val')?.addEventListener('blur', (e) => {
  if (!e.target.value || Number(e.target.value) < 1) {
    state.customizer.quantity = 1;
    renderCustomizer();
  }
});
document.getElementById('cust-add-btn')?.addEventListener('click', () => {
  const prod =
    state.products.find((p) => p.id === state.customizer.productId) ||
    state.products.find((p) => !p.isFood);
  const ok = addToCart(prod, state.customizer, state.customizer.quantity);
  if (ok) openCart();
});

// Menu card direct quantity digit input
document.addEventListener('input', (e) => {
  const qtyEl = e.target.closest('[data-action="spot-qty-input"]');
  if (!qtyEl) return;
  const id = qtyEl.dataset.id;
  const prod = state.products.find((p) => p.id === id);
  if (!prod) return;
  const raw = String(qtyEl.value || '').replace(/\D/g, '');
  if (!raw) return;
  let parsed = parseInt(raw, 10);
  if (isNaN(parsed) || parsed < 1) parsed = 1;
  if (prod.stock <= 0) {
    qtyEl.value = '1';
    showToast('error', `${prod.name} is currently out of stock.`);
    return;
  }
  if (parsed > prod.stock) {
    parsed = prod.stock;
    qtyEl.value = String(prod.stock);
    showToast('error', `Only ${prod.stock} ${prod.name} available in stock — cannot exceed available stock.`);
  } else if (qtyEl.value !== String(parsed)) {
    qtyEl.value = String(parsed);
  }
  const updatedQty = setProductQtyOnSpot(id, parsed, true);
  const plusBtn = qtyEl.parentElement?.querySelector('[data-action="spot-plus"]');
  if (plusBtn) plusBtn.disabled = updatedQty >= prod.stock;
});

document.addEventListener('focusout', (e) => {
  const qtyEl = e.target.closest('[data-action="spot-qty-input"]');
  if (!qtyEl) return;
  const id = qtyEl.dataset.id;
  const currentQty = getProductQtyInCart(id);
  if (!qtyEl.value || Number(qtyEl.value) < 1) {
    qtyEl.value = String(Math.max(1, currentQty));
  }
  renderMenu();
  renderHome();
});

// Cart & Checkout Coupons
document.getElementById('cart-coupon-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const inp = document.getElementById('cart-coupon-input');
  const phoneInp = document.getElementById('cart-coupon-phone');
  const fb = document.getElementById('cart-coupon-feedback');
  const res = await applyCouponCode(inp.value, phoneInp ? phoneInp.value : null);
  if (fb) {
    if (!res.ok) {
      fb.dataset.hasError = '1';
      fb.style.color = 'var(--fb-error)';
      fb.textContent = res.message;
      if (res.needsPhone) phoneInp?.focus();
    } else {
      delete fb.dataset.hasError;
      inp.value = '';
    }
  }
});

document.getElementById('checkout-coupon-apply')?.addEventListener('click', async () => {
  const inp = document.getElementById('checkout-coupon-input');
  const phoneInp = document.getElementById('del-phone');
  const res = await applyCouponCode(inp.value, phoneInp?.value || '');
  showToast(res.ok ? 'success' : 'error', res.message);
  if (res.ok) {
    inp.value = '';
  } else if (res.needsPhone) {
    const errPhoneEl = document.getElementById('err-del-phone');
    if (errPhoneEl) errPhoneEl.textContent = res.message;
    phoneInp?.focus();
  }
});

function attachPhoneInputGuard(inputEl) {
  if (!inputEl) return;
  inputEl.addEventListener('focus', (e) => {
    if (!e.target.value || !e.target.value.startsWith('03')) {
      e.target.value = '03';
    }
  });
  inputEl.addEventListener('keydown', (e) => {
    const start = e.target.selectionStart ?? 0;
    const end = e.target.selectionEnd ?? 0;
    if (
      (e.key === 'Backspace' && start <= 2 && end <= 2) ||
      (e.key === 'Delete' && start < 2)
    ) {
      e.preventDefault();
    }
  });
  inputEl.addEventListener('input', (e) => {
    const sanitized = sanitizePakistaniPhoneInput(e.target.value);
    if (e.target.value !== sanitized) {
      e.target.value = sanitized;
    }
    state.deliveryDraft.phone = sanitized;
    syncPhoneInputs(sanitized, e.target);
    const errPhoneEl = document.getElementById('err-del-phone');
    if (errPhoneEl && !validatePhone(sanitized)) errPhoneEl.textContent = '';

    if (state.appliedCoupon?.code === 'FIRST20' && hasPhoneUsedFirstOrder(sanitized)) {
      state.appliedCoupon = null;
      persistAll();
      renderAll();
      showToast('error', 'FIRST20 removed: this account or phone number already has a previous order.');
    } else if (
      state.appliedCoupon?.code === 'FIRST20' &&
      /^03[0-9]{9}$/.test(sanitized) &&
      state.apiOnline
    ) {
      apiFetch('/orders/check-first-phone', {
        method: 'POST',
        body: JSON.stringify({ phone: sanitized }),
      })
        .then((check) => {
          if (check?.used && state.appliedCoupon?.code === 'FIRST20') {
            state.appliedCoupon = null;
            persistAll();
            renderAll();
            showToast('error', 'FIRST20 removed: this account or phone number already has a previous order.');
          }
        })
        .catch(() => {});
      persistAll();
      renderCheckoutReminder();
    } else {
      persistAll();
      renderCheckoutReminder();
    }
  });
  inputEl.addEventListener('blur', (e) => {
    if (state.appliedCoupon?.code === 'FIRST20' && validatePhone(e.target.value)) {
      state.appliedCoupon = null;
      persistAll();
      renderAll();
      showToast('error', 'FIRST20 removed: phone number must be 11 digits starting with 03.');
    }
  });
}

attachPhoneInputGuard(document.getElementById('del-phone'));
attachPhoneInputGuard(document.getElementById('cart-coupon-phone'));

document.getElementById('pay-online-btn')?.addEventListener('click', () => {
  state.paymentMethod = 'ONLINE';
  renderCheckout();
});
document.getElementById('pay-cod-btn')?.addEventListener('click', () => {
  state.paymentMethod = 'COD';
  renderCheckout();
});

// Auth Mode & Password live checklist
document.getElementById('tab-login-mode')?.addEventListener('click', () => {
  state.authMode = 'login';
  renderAuth();
});
document.getElementById('tab-signup-mode')?.addEventListener('click', () => {
  state.authMode = 'signup';
  renderAuth();
});
function performSignOut() {
  const hadServerSession = state.apiOnline && Boolean(state.authToken);
  state.currentUserEmail = null;
  state.authToken = null;
  state.serverUser = null;
  state.adminSession = null;
  state.adminCustomerCount = null;
  state.redeemPoints = false;
  state.verifiedStudent = null;
  state.pendingOtp = null;
  if (hadServerSession) {
    state.cart = [];
    state.wishlist = [];
  }
  state.deliveryDraft = { fullName: '', phone: '03', email: '', address: '', city: '', postalCode: '' };
  ['del-name', 'del-phone', 'del-email', 'del-address', 'del-city', 'del-postal'].forEach((id) => {
    const input = document.getElementById(id);
    if (input) input.value = id === 'del-phone' ? '03' : '';
  });
  if (state.appliedCoupon?.code === 'STUDENT10') {
    state.appliedCoupon = null;
  }
  persistAll();
  renderAll();
  showToast('success', 'Signed out of OHO COFFE CO.');
}
document.getElementById('logout-btn')?.addEventListener('click', performSignOut);
document.getElementById('admin-logout-btn')?.addEventListener('click', performSignOut);
document.getElementById('admin-refresh-btn')?.addEventListener('click', async (event) => {
  if (!isAdminAuthenticated()) return;
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const synced = await bootstrapFromServer();
    renderAdmin();
    showToast(synced ? 'success' : 'error', synced ? 'Store data refreshed.' : 'Could not refresh store data.');
  } finally {
    button.disabled = false;
  }
});
document.getElementById('auth-password')?.addEventListener('input', (e) => {
  const r = checkPasswordRules(e.target.value);
  document.getElementById('rule-len')?.classList.toggle('pass', r.minLength);
  document.getElementById('rule-upper')?.classList.toggle('pass', r.hasUpper);
  document.getElementById('rule-lower')?.classList.toggle('pass', r.hasLower);
  document.getElementById('rule-num')?.classList.toggle('pass', r.hasNumber);
  document.getElementById('rule-spec')?.classList.toggle('pass', r.hasSpecial);
});

// Auth Submit
document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('auth-name').value;
  const email = document.getElementById('auth-email').value;
  const password = document.getElementById('auth-password').value;
  const confirm = document.getElementById('auth-confirm').value;

  const setErr = (id, msg) => {
    const el = document.getElementById(id);
    if (el) el.textContent = msg || '';
  };

  let hasErr = false;
  if (state.authMode === 'signup') {
    const ne = validateLettersOnlyName(name, 'Full Name');
    setErr('err-auth-name', ne);
    if (ne) hasErr = true;

    const ee = validateEmail(email);
    setErr('err-auth-email', ee);
    if (ee) hasErr = true;

    const pe = validatePassword(password);
    setErr('err-auth-password', pe);
    if (pe) hasErr = true;

    let ce = null;
    if (!confirm) ce = 'Confirm Password is required.';
    else if (confirm !== password) ce = 'Confirm Password must match your password.';
    setErr('err-auth-confirm', ce);
    if (ce) hasErr = true;

    if (hasErr) return;

    const normEmail = email.trim().toLowerCase();
    if (normEmail === ADMIN_ACCOUNT_CONFIG.email) {
      setErr('err-auth-email', 'This email is reserved for system administration.');
      return;
    }

    if (state.apiOnline) {
      try {
        const res = await apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: normEmail,
            password,
            isVerifiedStudent: Boolean(state.verifiedStudent?.uniEmail),
            uniEmail: state.verifiedStudent?.uniEmail || '',
          }),
        });
        state.authToken = res.token;
        state.serverUser = res.user;
        state.adminSession = null;
        state.currentUserEmail = res.user.email;
        persistAll();
        await bootstrapFromServer({ mergeGuestCartWishlist: true });
        showToast('success', `Welcome to OHO COFFE CO., ${res.user.name}!`);
        resumeAfterAuth();
      } catch (err) {
        setErr('err-auth-email', err.message);
      }
      return;
    }

    if (state.users.some((u) => u.email === normEmail)) {
      setErr('err-auth-email', 'An account with this email already exists.');
      return;
    }

    state.users.push({
      name: name.trim(),
      email: normEmail,
      password,
      role: 'customer',
      loyaltyPoints: 0,
      pointsEarned: 0,
      pointsUsed: 0,
      isVerifiedStudent: Boolean(state.verifiedStudent?.uniEmail),
      uniEmail: state.verifiedStudent?.uniEmail || '',
      phone: '',
      address: '',
      city: '',
      postalCode: '',
    });
    state.adminSession = null;
    state.currentUserEmail = normEmail;
    persistAll();
    renderAll();
    showToast('success', `Welcome to OHO COFFE CO., ${name.trim()}!`);
    resumeAfterAuth();
  } else {
    const ee = validateEmail(email);
    setErr('err-auth-email', ee);
    const pe = password ? null : 'Password is required.';
    setErr('err-auth-password', pe);
    if (ee || pe) return;

    const normEmail = email.trim().toLowerCase();
    if (state.apiOnline) {
      try {
        const res = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: normEmail, password }),
        });
        state.authToken = res.token;
        state.serverUser = res.user;
        state.currentUserEmail = res.user.email;
        state.adminSession =
          res.user.role === 'admin'
            ? {
                email: res.user.email,
                name: res.user.name,
                tokenHash: ADMIN_ACCOUNT_CONFIG.passHash,
              }
            : null;
        persistAll();
        await bootstrapFromServer({ mergeGuestCartWishlist: true });
        showToast('success', `Welcome back, ${res.user.name}!`);
        if (isAdminAuthenticated()) navigateTo('admin');
        else resumeAfterAuth();
      } catch (err) {
        setErr('err-auth-password', err.message);
      }
      return;
    }

    if (normEmail === ADMIN_ACCOUNT_CONFIG.email) {
      const digest = await sha256Hex(password);
      if (digest !== ADMIN_ACCOUNT_CONFIG.passHash) {
        setErr('err-auth-password', 'Invalid email or password.');
        return;
      }
      state.adminSession = {
        email: ADMIN_ACCOUNT_CONFIG.email,
        name: ADMIN_ACCOUNT_CONFIG.name,
        tokenHash: digest,
      };
      state.currentUserEmail = ADMIN_ACCOUNT_CONFIG.email;
      persistAll();
      renderAll();
      showToast('success', 'Signed in as Roastery Administrator.');
      navigateTo('admin');
      return;
    }

    const found = state.users.find((u) => u.email === normEmail && u.password === password);
    if (!found) {
      setErr('err-auth-password', 'Invalid email or password.');
      return;
    }
    state.adminSession = null;
    state.currentUserEmail = found.email;
    persistAll();
    renderAll();
    showToast('success', `Welcome back, ${found.name}!`);
    resumeAfterAuth();
  }
});

// Checkout Submit
document.getElementById('checkout-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!isCustomerSignedIn()) {
    navigateTo('checkout'); // sends the guest to sign in first
    return;
  }
  const del = {
    fullName: document.getElementById('del-name').value,
    phone: document.getElementById('del-phone').value,
    email: document.getElementById('del-email').value,
    address: document.getElementById('del-address').value,
    city: document.getElementById('del-city').value,
    postalCode: document.getElementById('del-postal').value,
  };
  const setErr = (id, msg) => {
    const el = document.getElementById(id);
    if (el) el.textContent = msg || '';
  };

  const errs = {
    'err-del-name': validateLettersOnlyName(del.fullName, 'Full Name'),
    'err-del-phone': validatePhone(del.phone),
    'err-del-email': validateEmail(del.email),
    'err-del-address': validateRequiredText(del.address, 'Street Address', 5),
    'err-del-city': validateLettersOnlyName(del.city, 'City'),
    'err-del-postal': validatePostalCode(del.postalCode),
  };

  let invalid = false;
  for (const [id, msg] of Object.entries(errs)) {
    setErr(id, msg);
    if (msg) invalid = true;
  }
  const invalidCardField = state.paymentMethod === 'ONLINE' && validateDemoCard();
  if (invalid) {
    showToast('error', 'Please fix the highlighted delivery fields.');
    return;
  }
  if (invalidCardField) {
    invalidCardField.focus();
    return;
  }

  if (state.appliedCoupon?.code === 'FIRST20' && hasPhoneUsedFirstOrder(del.phone)) {
    state.appliedCoupon = null;
    persistAll();
    renderCheckout();
    showToast('error', 'FIRST20 is for first orders only — this account or phone number has already placed an order.');
    return;
  }

  if (state.appliedCoupon?.code === 'STUDENT10' && !isStudentVerified()) {
    state.appliedCoupon = null;
    state.showCheckoutStudentVerify = true;
    persistAll();
    renderCheckout();
    showToast('error', 'Please verify your student email with OTP before using STUDENT10.');
    return;
  }

  // Final stock limit validation before order placement
  for (const item of state.cart) {
    const p = state.products.find((pr) => pr.id === item.productId);
    const totalRequested = getProductQtyInCart(item.productId);
    if (!p || totalRequested > p.stock) {
      showToast(
        'error',
        `Stock limit exceeded for ${item.name} (only ${p ? p.stock : 0} available). Please adjust your cart.`,
      );
      return;
    }
  }

  if (state.apiOnline) {
    try {
      const res = await apiFetch('/orders', {
        method: 'POST',
        body: JSON.stringify({
          delivery: del,
          items: state.cart.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            customization: i.customization,
          })),
          paymentMethod: state.paymentMethod,
          couponCode: state.appliedCoupon?.code || null,
          redeemPoints: state.redeemPoints,
          verifiedStudentEmail: getVerifiedStudentEmail(),
        }),
      });
      state.products = res.products;
      state.orders.unshift(res.order);
      if (state.serverUser && res.order.loyaltyPointsUsed > 0) {
        state.serverUser.loyaltyPoints = Math.max(
          0,
          state.serverUser.loyaltyPoints - res.order.loyaltyPointsUsed,
        );
      }
      state.deliveryDraft = { ...del };
      state.cart = [];
      state.appliedCoupon = null;
      state.redeemPoints = false;
      state.lastConfirmedOrderId = res.order.id;
      persistAll();
      renderAll();
      showToast('success', `Order ${res.order.id} placed! We will call you to confirm it.`);
    } catch (err) {
      showToast('error', err.message);
    }
    return;
  }

  const totals = getCartTotals(state.paymentMethod);
  const nextId = `OHO-${1043 + state.orders.length}`;
  const pointsEarned = Math.floor(totals.finalTotal / 10);
  const user = getCurrentUser();

  const newOrder = {
    id: nextId,
    customerName: del.fullName.trim(),
    customerEmail: del.email.trim().toLowerCase(),
    userEmail: user?.email || del.email.trim().toLowerCase(),
    delivery: { ...del },
    items: state.cart.map((i) => ({
      productId: i.productId,
      name: i.name,
      isFood: Boolean(i.isFood),
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: Math.round(i.unitPrice * i.quantity),
      customization: i.customization,
    })),
    subtotal: totals.subtotal,
    couponCode: state.appliedCoupon?.code || null,
    couponDiscount: totals.couponDiscount,
    loyaltyDiscount: totals.loyaltyDiscount,
    loyaltyPointsUsed: totals.loyaltyPointsUsed,
    deliveryCharge: totals.deliveryCharge,
    taxRate: totals.taxRate,
    taxAmount: totals.taxAmount,
    totalAmount: totals.finalTotal,
    paymentMethod: state.paymentMethod,
    paymentStatus: 'Pending',
    orderStatus: 'Pending',
    stockDeducted: false,
    pointsEarned,
    pointsAwarded: false,
    reviewSubmitted: false,
    reviewPromptDismissed: false,
    createdAt: new Date().toISOString(),
  };

  // Stock is taken when the order is confirmed after the call (see the admin status change).

  // Cut only the redeemed previous loyalty points when order is placed;
  // newly earned points are added only after delivery in Admin.
  if (user) {
    user.loyaltyPoints = Math.max(0, user.loyaltyPoints - totals.loyaltyPointsUsed);
    user.pointsUsed += totals.loyaltyPointsUsed;
    user.phone = del.phone;
    user.address = del.address;
    user.city = del.city;
    user.postalCode = del.postalCode;
  }

  state.orders.unshift(newOrder);
  state.deliveryDraft = { ...del };
  state.cart = [];
  state.appliedCoupon = null;
  state.redeemPoints = false;
  state.lastConfirmedOrderId = newOrder.id;
  persistAll();
  renderAll();
  showToast('success', `Order ${newOrder.id} placed! We will call you to confirm it.`);
});

document.getElementById('conf-track-btn')?.addEventListener('click', () => {
  const id = state.lastConfirmedOrderId;
  state.lastConfirmedOrderId = null;
  navigateTo('track');
  renderTrack(id);
});

// Track Form
document.getElementById('track-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = String(document.getElementById('track-input').value || '').trim().toUpperCase();
  if (state.apiOnline && id) {
    try {
      const ord = await apiFetch(`/orders/track/${encodeURIComponent(id)}`);
      const idx = state.orders.findIndex((o) => o.id.toUpperCase() === id);
      if (idx === -1) state.orders.unshift(ord);
      else state.orders[idx] = ord;
    } catch {}
  }
  renderTrack(id);
});

// Contact Form
document.getElementById('contact-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('contact-name').value;
  const email = document.getElementById('contact-email').value;
  const subject = document.getElementById('contact-subject').value;
  const message = document.getElementById('contact-message').value;

  const setErr = (id, msg) => {
    const el = document.getElementById(id);
    if (el) el.textContent = msg || '';
  };

  const errs = {
    'err-contact-name': validateLettersOnlyName(name, 'Full Name'),
    'err-contact-email': validateEmail(email),
    'err-contact-subject': validateRequiredText(subject, 'Subject', 2),
    'err-contact-message': validateRequiredText(message, 'Message', 5),
  };

  let invalid = false;
  for (const [id, msg] of Object.entries(errs)) {
    setErr(id, msg);
    if (msg) invalid = true;
  }
  if (invalid) return;

  if (state.apiOnline) {
    try {
      await apiFetch('/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, subject, message }),
      });
    } catch (err) {
      showToast('error', err.message);
      return;
    }
  }

  state.messages.unshift({
    id: `msg-${Date.now()}`,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    subject: subject.trim(),
    message: message.trim(),
    createdAt: new Date().toISOString(),
  });
  persistAll();
  e.target.reset();
  document.getElementById('contact-success-banner')?.classList.remove('hidden');
  showToast('success', 'Thank you! Your message has been sent.');
});

// Admin Login & Admin Add Product Form (delegated)
document.addEventListener('submit', async (e) => {
  if (e.target.id === 'admin-login-form') {
    e.preventDefault();
    const email = String(document.getElementById('admin-login-email')?.value || '').trim().toLowerCase();
    const pass = String(document.getElementById('admin-login-password')?.value || '');
    const errEl = document.getElementById('err-admin-login');
    if (!email || !pass) {
      if (errEl) errEl.textContent = 'Please enter both administrator email and password.';
      return;
    }
    if (state.apiOnline) {
      try {
        const res = await apiFetch('/auth/admin-login', {
          method: 'POST',
          body: JSON.stringify({ email, password: pass }),
        });
        state.authToken = res.token;
        state.serverUser = res.user;
        state.currentUserEmail = res.user.email;
        state.adminSession = {
          email: res.user.email,
          name: res.user.name,
          tokenHash: ADMIN_ACCOUNT_CONFIG.passHash,
        };
        persistAll();
        await fetchAdminDashboardFromServer();
        showToast('success', 'Signed in to your workspace.');
      } catch (err) {
        if (errEl) errEl.textContent = err.message;
        showToast('error', err.message);
      }
      return;
    }
    const digest = await sha256Hex(pass);
    if (email !== ADMIN_ACCOUNT_CONFIG.email || digest !== ADMIN_ACCOUNT_CONFIG.passHash) {
      if (errEl) errEl.textContent = 'Access denied: invalid administrator credentials.';
      showToast('error', 'Invalid administrator credentials.');
      return;
    }
    state.adminSession = {
      email: ADMIN_ACCOUNT_CONFIG.email,
      name: ADMIN_ACCOUNT_CONFIG.name,
      tokenHash: digest,
    };
    state.currentUserEmail = ADMIN_ACCOUNT_CONFIG.email;
    persistAll();
    renderAll();
    showToast('success', 'Signed in to your workspace.');
    return;
  }

  if (e.target.id === 'admin-add-product-form') {
    e.preventDefault();
    if (!isAdminAuthenticated()) {
      showToast('error', 'Unauthorized: Administrator access required.');
      return;
    }
    const name = document.getElementById('adm-prod-name').value.trim();
    const category = document.getElementById('adm-prod-cat').value;
    const price = Math.max(100, Number(document.getElementById('adm-prod-price').value || 500));
    const stock = Math.max(1, Number(document.getElementById('adm-prod-stock').value || 50));
    const error = document.getElementById('adm-add-error');
    if (name.length < 2) {
      error.textContent = 'Enter an item name with at least two characters.';
      return;
    }

    if (state.apiOnline && state.authToken) {
      const submit = e.target.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const created = await apiFetch('/admin/products', {
          method: 'POST',
          body: JSON.stringify({ name, category, price, stock }),
        });
        state.products.push(created);
      } catch (err) {
        error.textContent = err.message;
        return;
      } finally {
        submit.disabled = false;
      }
    } else {
      addLocalProduct(name, category, price, stock);
    }
    document.getElementById('adm-new-item').close();
    state.adminProductFilter = 'All';
    state.adminProductSearch = '';
    persistAll();
    renderAll();
    showToast('success', `${name} added to the menu.`);
  }
});

function addLocalProduct(name, category, price, stock) {
  const isFood = category === 'Bakery & Bites';
  const imgMap = {
    Espresso: './src/assets/images/coffee_espresso.jpg',
    'Hot Classics': './src/assets/images/coffee_latte.jpg',
    Signature: './src/assets/images/coffee_mocha.jpg',
    'Iced & Cold': './src/assets/images/coffee_cold_brew_dark.jpg',
    'Bakery & Bites': './src/assets/images/food_croissant.jpg',
  };
  state.products.push({
    id: `prod-${Date.now()}`,
    name,
    description: isFood
      ? 'Freshly baked artisan treat from the OHO COFFE CO. kitchen.'
      : 'Small-batch artisanal roast handcrafted by OHO COFFE CO.',
    price,
    category,
    isFood,
    stock,
    image: imgMap[category] || imgMap.Signature,
    roastLevel: isFood ? undefined : 'Medium-Dark',
    caffeineMg: isFood ? undefined : 145,
    tastingNotes: isFood ? 'Warm butter, toasted crumb' : 'Rich cocoa, toasted oak, caramel',
  });
}

// Newsletter
document.getElementById('newsletter-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = document.getElementById('newsletter-email');
  const err = validateEmail(inp.value);
  if (err) {
    showToast('error', err);
    return;
  }
  state.newsletter.push(inp.value.trim().toLowerCase());
  persistAll();
  inp.value = '';
  showToast('success', 'Subscribed to OHO COFFE CO. Reserve dispatches!');
});

// Review Modal Controls (Optional post-delivery feedback)
document.getElementById('review-star-picker')?.addEventListener('click', (e) => {
  const starBtn = e.target.closest('[data-review-star]');
  if (!starBtn) return;
  state.reviewDraft.rating = Number(starBtn.dataset.reviewStar);
  const errEl = document.getElementById('err-review-rating');
  if (errEl) errEl.textContent = '';
  updateStarPickerUI();
});

document.getElementById('review-modal-close')?.addEventListener('click', () => closeReviewModal(true));
document.getElementById('review-skip-btn')?.addEventListener('click', () => closeReviewModal(true));
document.getElementById('review-modal-backdrop')?.addEventListener('click', (e) => {
  if (e.target.id === 'review-modal-backdrop') closeReviewModal(true);
});

document.getElementById('review-submit-btn')?.addEventListener('click', async () => {
  if (!state.reviewDraft.rating) {
    const errEl = document.getElementById('err-review-rating');
    if (errEl) errEl.textContent = 'Please select 1 to 5 stars, or click Not Now to skip.';
    return;
  }
  const ord = state.orders.find((o) => o.id === state.reviewDraft.orderId);
  const desc = document.getElementById('review-desc')?.value.trim() || '';
  const fav = ord?.items?.map((i) => i.name).slice(0, 2).join(' · ') || 'OHO COFFE CO. Brew';
  const reviewerName = ord?.customerName || getCurrentUser()?.name || 'Verified Guest';

  if (state.apiOnline) {
    try {
      const savedRev = await apiFetch('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          orderId: ord?.id || null,
          name: reviewerName,
          rating: state.reviewDraft.rating,
          quote: desc,
          favorite: fav,
        }),
      });
      state.reviews.unshift(savedRev);
      if (ord) {
        ord.reviewSubmitted = true;
        ord.reviewPromptDismissed = true;
      }
      closeReviewModal(false);
      persistAll();
      renderAll();
      showToast('success', 'Thank you for rating your OHO COFFE CO. order!');
    } catch (err) {
      showToast('error', err.message);
    }
    return;
  }

  state.reviews.unshift({
    id: `rev-${Date.now()}`,
    name: reviewerName,
    rating: state.reviewDraft.rating,
    quote: desc,
    favorite: fav,
    orderId: ord?.id || null,
    createdAt: new Date().toISOString(),
  });
  if (ord) {
    ord.reviewSubmitted = true;
    ord.reviewPromptDismissed = true;
  }
  closeReviewModal(false);
  persistAll();
  renderAll();
  showToast('success', 'Thank you for rating your OHO COFFE CO. order!');
});

// Back to top
window.addEventListener(
  'scroll',
  () => {
    document.getElementById('back-to-top')?.classList.toggle('visible', window.scrollY > 360);
  },
  { passive: true },
);
document.getElementById('back-to-top')?.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// Initial render + hydrate from Node.js / MySQL backend
window.addEventListener('hashchange', () => {
  if (location.hash === '#admin') navigateTo('admin');
  else if (state.activeView === 'admin') navigateTo('home');
});
if (location.hash === '#admin') navigateTo('admin');
else renderAll();
bootstrapFromServer();
})();
