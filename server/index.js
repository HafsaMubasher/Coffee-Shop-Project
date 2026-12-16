const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { pool } = require('./db');
const { ensureSchemaAndSeed, loadSharedData } = require('./seed');
const { signToken, optionalAuth, requireAuth, requireAdmin } = require('./middleware/auth');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const sharedData = loadSharedData();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// ==================== HELPERS ====================
function mapProductRow(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    price: Number(r.price),
    category: r.category,
    isFood: Boolean(r.is_food),
    stock: Number(r.stock),
    image: r.image,
    badge: r.badge || undefined,
    featured: Boolean(r.featured),
    roastLevel: r.roast_level || undefined,
    caffeineMg: r.caffeine_mg ? Number(r.caffeine_mg) : undefined,
    tastingNotes: r.tasting_notes || '',
  };
}

function mapUserRow(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    loyaltyPoints: Number(u.loyalty_points),
    pointsEarned: Number(u.points_earned),
    pointsUsed: Number(u.points_used),
    isVerifiedStudent: Boolean(u.is_verified_student),
    uniEmail: u.uni_email || '',
    phone: u.phone || '',
    address: u.address || '',
    city: u.city || '',
    postalCode: u.postal_code || '',
  };
}

function calcServerUnitPrice(basePrice, customization, isFood, toppingOptions = sharedData.TOPPING_OPTIONS) {
  if (isFood) return Math.max(100, Math.round(Number(basePrice) || 0));
  let total = Number(basePrice) || 0;
  total += sharedData.SIZE_PRICE_DELTA[customization.size] ?? 0;
  total += sharedData.MILK_PRICE_DELTA[customization.milkType] ?? 0;
  if (customization.extraShot) total += sharedData.EXTRA_SHOT_PRICE;
  for (const name of customization.toppings || []) {
    const found = toppingOptions.find((t) => t.name === name);
    if (found) total += found.price;
  }
  return Math.max(150, Math.round(total));
}

async function loadActiveCoupons(connOrPool = pool) {
  const [rows] = await connOrPool.query(
    `SELECT id, code, title, description, discount_percentage, rule_label, starts_at, expires_at, usage_limit
     FROM coupons
     WHERE is_active = 1
       AND (starts_at IS NULL OR starts_at <= NOW())
       AND (expires_at IS NULL OR expires_at >= NOW())
     ORDER BY id ASC`,
  );
  return rows.map((c) => ({
    id: Number(c.id),
    code: c.code,
    title: c.title,
    description: c.description || '',
    discountPercentage: Number(c.discount_percentage),
    ruleLabel: c.rule_label || '',
    usageLimit: c.usage_limit !== null ? Number(c.usage_limit) : null,
  }));
}

async function loadActiveToppings(connOrPool = pool) {
  const [rows] = await connOrPool.query(
    `SELECT id, name, price, raw_material_id
     FROM toppings
     WHERE is_active = 1
     ORDER BY id ASC`,
  );
  return rows.map((t) => ({
    id: Number(t.id),
    name: t.name,
    price: Number(t.price),
    rawMaterialId: t.raw_material_id || null,
  }));
}

async function fetchUserCart(userId, toppingOptions = null) {
  const activeToppings = toppingOptions || (await loadActiveToppings(pool));
  const [rows] = await pool.query(
    `SELECT ci.id AS cart_item_id, ci.product_id, ci.quantity,
            p.name, p.price, p.image, p.is_food,
            cc.id AS customization_id, cc.size, cc.milk_type, cc.temperature, cc.sugar_level, cc.extra_shot
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     LEFT JOIN coffee_customizations cc ON cc.cart_item_id = ci.id
     WHERE ci.user_id = ?
     ORDER BY ci.id ASC`,
    [userId],
  );
  if (rows.length === 0) return [];

  const custIds = rows.map((r) => r.customization_id).filter(Boolean);
  const toppingsByCust = new Map();
  if (custIds.length > 0) {
    const [ctRows] = await pool.query(
      `SELECT customization_id, topping_name
       FROM customization_toppings
       WHERE customization_id IN (${custIds.map(() => '?').join(',')})
       ORDER BY id ASC`,
      custIds,
    );
    for (const ct of ctRows) {
      if (!toppingsByCust.has(ct.customization_id)) toppingsByCust.set(ct.customization_id, []);
      toppingsByCust.get(ct.customization_id).push(ct.topping_name);
    }
  }

  return rows.map((r) => {
    const isFood = Boolean(r.is_food);
    const cust = isFood
      ? {
          size: 'Medium',
          milkType: 'Regular',
          temperature: 'Hot',
          sugarLevel: 'Classic',
          extraShot: false,
          toppings: [],
          isFood: true,
        }
      : {
          size: r.size || 'Medium',
          milkType: r.milk_type || 'Regular',
          temperature: r.temperature || 'Hot',
          sugarLevel: r.sugar_level || 'Classic',
          extraShot: Boolean(r.extra_shot),
          toppings: toppingsByCust.get(r.customization_id) || [],
          isFood: false,
        };
    return {
      cartItemId: `db-${r.cart_item_id}`,
      productId: r.product_id,
      name: r.name,
      image: r.image,
      isFood,
      unitPrice: calcServerUnitPrice(r.price, cust, isFood, activeToppings),
      quantity: Number(r.quantity),
      customization: cust,
    };
  });
}

async function fetchUserWishlist(userId) {
  const [rows] = await pool.query(
    'SELECT product_id FROM wishlist WHERE user_id = ? ORDER BY created_at ASC',
    [userId],
  );
  return rows.map((r) => r.product_id);
}

async function fetchOrdersWithItems(whereClause = '', params = []) {
  const [orders] = await pool.query(
    `SELECT * FROM orders ${whereClause} ORDER BY created_at DESC`,
    params,
  );
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
  const [items] = await pool.query(
    `SELECT * FROM order_items WHERE order_id IN (${ids.map(() => '?').join(',')}) ORDER BY id ASC`,
    ids,
  );
  const byOrder = new Map();
  for (const it of items) {
    if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
    let parsedCust = {};
    try {
      parsedCust = JSON.parse(it.customization_json);
    } catch {}
    byOrder.get(it.order_id).push({
      productId: it.product_id,
      name: it.name,
      isFood: Boolean(it.is_food),
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      lineTotal: Number(it.line_total),
      customization: parsedCust,
    });
  }
  return orders.map((o) => ({
    id: o.id,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    userEmail: o.user_email,
    delivery: {
      fullName: o.customer_name,
      phone: o.phone,
      email: o.customer_email,
      address: o.address,
      city: o.city,
      postalCode: o.postal_code,
    },
    items: byOrder.get(o.id) || [],
    subtotal: Number(o.subtotal),
    couponCode: o.coupon_code || null,
    couponDiscount: Number(o.coupon_discount),
    loyaltyDiscount: Number(o.loyalty_discount),
    loyaltyPointsUsed: Number(o.loyalty_points_used),
    deliveryCharge: Number(o.delivery_charge),
    taxRate: Number(o.tax_rate),
    taxAmount: Number(o.tax_amount),
    totalAmount: Number(o.total_amount),
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    orderStatus: o.order_status,
    pointsEarned: Number(o.points_earned),
    pointsAwarded: Boolean(o.points_awarded),
    reviewSubmitted: Boolean(o.review_submitted),
    reviewPromptDismissed: Boolean(o.review_prompt_dismissed),
    createdAt: new Date(o.created_at).toISOString(),
  }));
}

// ==================== HEALTH & BOOTSTRAP ====================
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, database: 'mysql', service: 'OHO COFFE CO. API' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/bootstrap', optionalAuth, async (req, res) => {
  try {
    const [prodRows] = await pool.query('SELECT * FROM products ORDER BY created_at ASC');
    const [revRows] = await pool.query('SELECT * FROM reviews ORDER BY created_at DESC');
    const [coupons, toppings] = await Promise.all([
      loadActiveCoupons(pool),
      loadActiveToppings(pool),
    ]);

    let user = null;
    let userOrders = [];
    let cart = [];
    let wishlist = [];
    if (req.user?.email) {
      const [uRows] = await pool.query('SELECT * FROM users WHERE email = ?', [req.user.email]);
      if (uRows[0]) {
        user = mapUserRow(uRows[0]);
        [userOrders, cart, wishlist] = await Promise.all([
          fetchOrdersWithItems('WHERE user_email = ?', [user.email]),
          fetchUserCart(user.id, toppings),
          fetchUserWishlist(user.id),
        ]);
      }
    }

    // Also include recent order IDs / public tracker orders without leaking personal info unless admin/owner
    const publicOrders =
      req.user?.role === 'admin'
        ? await fetchOrdersWithItems()
        : userOrders;

    res.json({
      products: prodRows.map(mapProductRow),
      reviews: revRows.map((r) => ({
        id: r.id,
        orderId: r.order_id,
        name: r.name,
        rating: Number(r.rating),
        quote: r.quote,
        favorite: r.favorite,
        createdAt: new Date(r.created_at).toISOString(),
      })),
      coupons,
      toppings,
      user,
      orders: publicOrders,
      cart,
      wishlist,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== AUTH & STUDENT OTP ====================
app.post('/api/auth/register', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const uniEmail = String(req.body.uniEmail || '').trim().toLowerCase();
    const isVerifiedStudent = Boolean(req.body.isVerifiedStudent && uniEmail);

    if (!/^[A-Za-z\s]{2,60}$/.test(name)) {
      return res.status(400).json({ error: 'Full Name must contain letters and spaces only.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Invalid email address.' });
    }
    if (email === sharedData.ADMIN_ACCOUNT_CONFIG.email) {
      return res.status(403).json({ error: 'This email is reserved for system administration.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const hash = await bcrypt.hash(password, 10);
    // Customers can NEVER register as admin
    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, is_verified_student, uni_email)
       VALUES (?, ?, ?, 'customer', ?, ?)`,
      [name, email, hash, isVerifiedStudent ? 1 : 0, uniEmail],
    );
    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
    const user = mapUserRow(rows[0]);
    const token = signToken({ id: user.id, email: user.email, role: user.role });
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    const found = rows[0];
    if (!found) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const ok = await bcrypt.compare(password, found.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const user = mapUserRow(found);
    const token = signToken({ id: user.id, email: user.email, role: user.role });
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/admin-login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ? AND role = "admin"', [email]);
    const admin = rows[0];
    if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
      return res.status(403).json({ error: 'Access denied: invalid administrator credentials.' });
    }
    const user = mapUserRow(admin);
    const token = signToken({ id: user.id, email: user.email, role: 'admin' });
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/student-otp/send', async (req, res) => {
  try {
    const uniEmail = String(req.body.uniEmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.(edu(\.[a-z]{2,})?|ac\.[a-z]{2,})$/i.test(uniEmail)) {
      return res.status(400).json({ error: 'Please use an official university email (.edu, .edu.pk, .ac.*).' });
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = Date.now() + 5 * 60 * 1000;
    await pool.query(
      `INSERT INTO student_otps (uni_email, code, expires_at) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)`,
      [uniEmail, code, expiresAt],
    );
    res.json({ ok: true, uniEmail, code, expiresAt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/student-otp/verify', optionalAuth, async (req, res) => {
  try {
    const uniEmail = String(req.body.uniEmail || '').trim().toLowerCase();
    const code = String(req.body.code || '').trim();
    const [rows] = await pool.query('SELECT * FROM student_otps WHERE uni_email = ?', [uniEmail]);
    const rec = rows[0];
    if (!rec) return res.status(400).json({ error: 'Please request an OTP first.' });
    if (Date.now() > Number(rec.expires_at)) {
      return res.status(400).json({ error: 'OTP expired. Please request a new OTP.' });
    }
    if (rec.code !== code) {
      return res.status(400).json({ error: 'Incorrect OTP code.' });
    }
    await pool.query('DELETE FROM student_otps WHERE uni_email = ?', [uniEmail]);
    if (req.user?.email) {
      await pool.query('UPDATE users SET is_verified_student = 1, uni_email = ? WHERE email = ?', [
        uniEmail,
        req.user.email,
      ]);
    }
    res.json({ ok: true, uniEmail });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== PRODUCTS ====================
app.get('/api/products', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM products ORDER BY created_at ASC');
    res.json(rows.map(mapProductRow));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== CART & WISHLIST ====================
app.put('/api/cart', requireAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    await conn.beginTransaction();

    const activeToppings = await loadActiveToppings(conn);
    const toppingByName = new Map(activeToppings.map((t) => [t.name, t]));

    await conn.query('DELETE FROM cart_items WHERE user_id = ?', [req.user.id]);

    for (const item of items) {
      const productId = String(item?.productId || '').trim();
      const reqQty = Math.max(1, parseInt(item?.quantity, 10) || 1);
      if (!productId) continue;

      const [pRows] = await conn.query('SELECT id, is_food, stock FROM products WHERE id = ?', [
        productId,
      ]);
      const prod = pRows[0];
      if (!prod || Number(prod.stock) <= 0) continue;
      const qty = Math.min(reqQty, Number(prod.stock));

      const [ciRes] = await conn.query(
        'INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)',
        [req.user.id, prod.id, qty],
      );

      if (!prod.is_food) {
        const cust = item.customization || {};
        const [ccRes] = await conn.query(
          `INSERT INTO coffee_customizations
            (cart_item_id, size, milk_type, temperature, sugar_level, extra_shot)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            ciRes.insertId,
            String(cust.size || 'Medium').slice(0, 20),
            String(cust.milkType || 'Regular').slice(0, 20),
            String(cust.temperature || 'Hot').slice(0, 20),
            String(cust.sugarLevel || 'Classic').slice(0, 30),
            cust.extraShot ? 1 : 0,
          ],
        );

        const selectedToppings = Array.isArray(cust.toppings) ? cust.toppings : [];
        for (const tName of selectedToppings) {
          const foundTopping = toppingByName.get(String(tName));
          if (!foundTopping) continue;
          await conn.query(
            `INSERT INTO customization_toppings (customization_id, topping_id, topping_name, price)
             VALUES (?, ?, ?, ?)`,
            [ccRes.insertId, foundTopping.id, foundTopping.name, foundTopping.price],
          );
        }
      }
    }

    await conn.commit();
    const cart = await fetchUserCart(req.user.id, activeToppings);
    res.json({ cart });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

app.post('/api/wishlist/toggle', requireAuth, async (req, res) => {
  try {
    const productId = String(req.body.productId || '').trim();
    if (!productId) return res.status(400).json({ error: 'Product ID is required.' });
    const [pRows] = await pool.query('SELECT id FROM products WHERE id = ?', [productId]);
    if (!pRows[0]) return res.status(404).json({ error: 'Product not found.' });

    const [existing] = await pool.query(
      'SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?',
      [req.user.id, productId],
    );
    let saved = false;
    if (existing.length > 0) {
      await pool.query('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?', [
        req.user.id,
        productId,
      ]);
    } else {
      await pool.query('INSERT INTO wishlist (user_id, product_id) VALUES (?, ?)', [
        req.user.id,
        productId,
      ]);
      saved = true;
    }
    const wishlist = await fetchUserWishlist(req.user.id);
    res.json({ saved, wishlist });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/wishlist', requireAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const productIds = Array.isArray(req.body.productIds)
      ? [...new Set(req.body.productIds.map((id) => String(id || '').trim()).filter(Boolean))]
      : [];
    await conn.beginTransaction();
    await conn.query('DELETE FROM wishlist WHERE user_id = ?', [req.user.id]);
    for (const productId of productIds) {
      const [pRows] = await conn.query('SELECT id FROM products WHERE id = ?', [productId]);
      if (pRows[0]) {
        await conn.query('INSERT IGNORE INTO wishlist (user_id, product_id) VALUES (?, ?)', [
          req.user.id,
          productId,
        ]);
      }
    }
    await conn.commit();
    const wishlist = await fetchUserWishlist(req.user.id);
    res.json({ wishlist });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

// ==================== ORDERS & STOCK VALIDATION ====================
app.post('/api/orders/check-first-phone', async (req, res) => {
  try {
    const phone = String(req.body.phone || '').trim();
    const [rows] = await pool.query('SELECT id FROM orders WHERE phone = ? LIMIT 1', [phone]);
    res.json({ used: rows.length > 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/orders', requireAuth, async (req, res) => {
  if (req.user.role === 'admin') {
    return res.status(403).json({ error: 'Please sign in with a customer account to place an order.' });
  }
  const conn = await pool.getConnection();
  try {
    const { delivery, items, paymentMethod, couponCode, redeemPoints, verifiedStudentEmail } = req.body;
    if (!delivery || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart items and delivery address are required.' });
    }
    if (!/^03[0-9]{9}$/.test(String(delivery.phone || '').trim())) {
      return res.status(400).json({ error: 'Phone number must be exactly 11 digits starting with 03.' });
    }

    // Strict UPPERCASE-only coupon check against MySQL coupons table
    let appliedCoupon = null;
    if (couponCode) {
      const code = String(couponCode).trim();
      if (code !== code.toUpperCase() || !/^[A-Z0-9]+$/.test(code)) {
        return res.status(400).json({ error: 'Coupon codes must be entered in exact UPPERCASE.' });
      }
      const activeCoupons = await loadActiveCoupons(pool);
      appliedCoupon = activeCoupons.find((c) => c.code === code) || null;
      if (!appliedCoupon) {
        return res.status(400).json({ error: `Invalid coupon code "${code}".` });
      }
    }

    await conn.beginTransaction();

    if (appliedCoupon && appliedCoupon.usageLimit !== null) {
      const [[{ usedCount }]] = await conn.query(
        'SELECT COUNT(*) AS usedCount FROM orders WHERE coupon_id = ?',
        [appliedCoupon.id],
      );
      if (Number(usedCount) >= appliedCoupon.usageLimit) {
        await conn.rollback();
        return res.status(400).json({ error: `Coupon "${appliedCoupon.code}" has reached its usage limit.` });
      }
    }

    const activeToppings = await loadActiveToppings(conn);

    // Aggregate quantities per productId to enforce total stock limit inside transaction
    const qtyByProduct = new Map();
    for (const item of items) {
      const q = Math.max(1, parseInt(item.quantity, 10) || 0);
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + q);
    }

    const productMap = new Map();
    for (const [productId, totalReq] of qtyByProduct.entries()) {
      const [pRows] = await conn.query('SELECT * FROM products WHERE id = ? FOR UPDATE', [productId]);
      const prod = pRows[0];
      if (!prod || totalReq > Number(prod.stock)) {
        await conn.rollback();
        return res.status(409).json({
          error: `Insufficient stock for ${prod ? prod.name : productId} (available: ${prod ? prod.stock : 0}).`,
        });
      }
      productMap.set(productId, prod);
    }

    // Verify coupon rules against MySQL
    // The order belongs to the signed-in account.
    const [uRows] = await conn.query('SELECT * FROM users WHERE email = ? FOR UPDATE', [
      req.user.email,
    ]);
    const userRow = uRows[0] || null;
    if (!userRow) {
      await conn.rollback();
      return res.status(401).json({ error: 'Your account could not be found. Please sign in again.' });
    }

    // FIRST20 is for an account's very first order (also blocked if the phone number was used before).
    if (appliedCoupon?.code === 'FIRST20') {
      const [usedRows] = await conn.query(
        'SELECT id FROM orders WHERE user_email = ? OR phone = ? LIMIT 1',
        [userRow.email, delivery.phone.trim()],
      );
      if (usedRows.length > 0) {
        await conn.rollback();
        return res.status(400).json({
          error: 'FIRST20 is valid on first orders only — this account or phone number already placed an order.',
        });
      }
    }

    if (appliedCoupon?.code === 'STUDENT10') {
      const stuOk = Boolean(userRow?.is_verified_student || verifiedStudentEmail);
      if (!stuOk) {
        await conn.rollback();
        return res.status(400).json({ error: 'Student email OTP verification is required for STUDENT10.' });
      }
    }

    // Compute authoritative totals
    const normalizedItems = [];
    let subtotal = 0;
    for (const item of items) {
      const prod = productMap.get(item.productId);
      const isFood = Boolean(prod.is_food);
      const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
      const cust = isFood
        ? { size: 'Medium', milkType: 'Regular', temperature: 'Hot', sugarLevel: 'Classic', extraShot: false, toppings: [], isFood: true }
        : { ...(item.customization || {}), isFood: false };
      const unitPrice = calcServerUnitPrice(prod.price, cust, isFood, activeToppings);
      const lineTotal = Math.round(unitPrice * qty);
      subtotal += lineTotal;
      normalizedItems.push({
        productId: prod.id,
        name: prod.name,
        isFood,
        quantity: qty,
        unitPrice,
        lineTotal,
        customization: cust,
      });
    }

    const couponDiscount = appliedCoupon
      ? Math.round((subtotal * appliedCoupon.discountPercentage) / 100)
      : 0;

    let loyaltyPointsUsed = 0;
    let loyaltyDiscount = 0;
    if (userRow && redeemPoints && Number(userRow.loyalty_points) >= 100) {
      const maxBlocks = Math.floor(Number(userRow.loyalty_points) / 100);
      const maxAllowed = Math.floor(Math.max(0, subtotal - couponDiscount));
      const blocks = Math.min(maxBlocks, maxAllowed);
      loyaltyPointsUsed = blocks * 100;
      loyaltyDiscount = blocks;
    }

    const discountedSubtotal = Math.max(0, subtotal - couponDiscount - loyaltyDiscount);
    const deliveryCharge = subtotal >= 2500 || subtotal === 0 ? 0 : 150;
    const method = paymentMethod === 'COD' ? 'COD' : 'ONLINE';
    const taxRate = method === 'COD' ? 0.16 : 0.08;
    const taxAmount = Math.round(discountedSubtotal * taxRate);
    const totalAmount = Math.round(discountedSubtotal + deliveryCharge + taxAmount);
    const pointsEarned = Math.floor(totalAmount / 10);

    const [[{ ordCount }]] = await conn.query('SELECT COUNT(*) AS ordCount FROM orders');
    const orderId = `OHO-${1043 + Number(ordCount)}`;
    const userEmail = userRow.email;

    await conn.query(
      `INSERT INTO orders
        (id, user_email, user_id, customer_name, customer_email, phone, address, city, postal_code,
         subtotal, coupon_code, coupon_id, coupon_discount, loyalty_discount, loyalty_points_used,
         delivery_charge, tax_rate, tax_amount, total_amount, payment_method, payment_status,
         order_status, points_earned, points_awarded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, 0)`,
      [
        orderId,
        userEmail,
        userRow.id,
        String(delivery.fullName).trim(),
        String(delivery.email).trim().toLowerCase(),
        String(delivery.phone).trim(),
        String(delivery.address).trim(),
        String(delivery.city).trim(),
        String(delivery.postalCode).trim(),
        subtotal,
        appliedCoupon?.code || null,
        appliedCoupon?.id || null,
        couponDiscount,
        loyaltyDiscount,
        loyaltyPointsUsed,
        deliveryCharge,
        taxRate,
        taxAmount,
        totalAmount,
        method,
        'Pending', // A test card does not confirm a payment.
        pointsEarned,
      ],
    );

    for (const ni of normalizedItems) {
      await conn.query(
        `INSERT INTO order_items (order_id, product_id, name, is_food, quantity, unit_price, line_total, customization_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          ni.productId,
          ni.name,
          ni.isFood ? 1 : 0,
          ni.quantity,
          ni.unitPrice,
          ni.lineTotal,
          JSON.stringify(ni.customization),
        ],
      );
    }

    // Stock is NOT reduced here. It is deducted when the order is confirmed after the
    // confirmation call (see PATCH /api/admin/orders/:id/status).

    {
      await conn.query('DELETE FROM cart_items WHERE user_id = ?', [userRow.id]);
      await conn.query(
        `UPDATE users
         SET loyalty_points = GREATEST(0, loyalty_points - ?),
             points_used = points_used + ?,
             phone = ?, address = ?, city = ?, postal_code = ?
         WHERE id = ?`,
        [
          loyaltyPointsUsed,
          loyaltyPointsUsed,
          String(delivery.phone).trim(),
          String(delivery.address).trim(),
          String(delivery.city).trim(),
          String(delivery.postalCode).trim(),
          userRow.id,
        ],
      );
    }

    await conn.commit();

    const [created] = await fetchOrdersWithItems('WHERE id = ?', [orderId]);
    const [prodRows] = await pool.query('SELECT * FROM products ORDER BY created_at ASC');
    res.status(201).json({ order: created, products: prodRows.map(mapProductRow) });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

app.get('/api/orders/track/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim().toUpperCase();
    const list = await fetchOrdersWithItems('WHERE UPPER(id) = ?', [id]);
    if (!list[0]) return res.status(404).json({ error: `No order found with ID "${id}".` });
    res.json(list[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== REVIEWS & CONTACT ====================
app.get('/api/reviews', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM reviews ORDER BY created_at DESC');
    res.json(
      rows.map((r) => ({
        id: r.id,
        orderId: r.order_id,
        name: r.name,
        rating: Number(r.rating),
        quote: r.quote,
        favorite: r.favorite,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/reviews', optionalAuth, async (req, res) => {
  try {
    const { orderId, name, rating, quote, favorite } = req.body;
    const rNum = Math.max(1, Math.min(5, Math.round(Number(rating) || 0)));
    if (!rNum) return res.status(400).json({ error: 'Rating 1-5 is required.' });
    const id = `rev-${Date.now()}`;
    await pool.query(
      `INSERT INTO reviews (id, order_id, user_id, name, rating, quote, favorite) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, orderId || null, req.user?.id || null, String(name || 'Verified Guest').trim(), rNum, String(quote || '').trim(), String(favorite || 'OHO COFFE CO. Order')],
    );
    if (orderId) {
      await pool.query(
        'UPDATE orders SET review_submitted = 1, review_prompt_dismissed = 1 WHERE id = ?',
        [orderId],
      );
    }
    const [rows] = await pool.query('SELECT * FROM reviews WHERE id = ?', [id]);
    const r = rows[0];
    res.status(201).json({
      id: r.id,
      orderId: r.order_id,
      name: r.name,
      rating: Number(r.rating),
      quote: r.quote,
      favorite: r.favorite,
      createdAt: new Date(r.created_at).toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body;
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: 'All contact fields are required.' });
    }
    const id = `msg-${Date.now()}`;
    await pool.query(
      `INSERT INTO contact_messages (id, name, email, subject, message) VALUES (?, ?, ?, ?, ?)`,
      [id, String(name).trim(), String(email).trim().toLowerCase(), String(subject).trim(), String(message).trim()],
    );
    res.status(201).json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== ADMIN ROLE-PROTECTED ROUTES ====================
app.get('/api/admin/dashboard', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const orders = await fetchOrdersWithItems();
    const [materials] = await pool.query('SELECT * FROM raw_materials');
    const [messages] = await pool.query('SELECT * FROM contact_messages ORDER BY created_at DESC');
    const [[{ customerCount }]] = await pool.query(
      'SELECT COUNT(*) AS customerCount FROM users WHERE role = "customer"',
    );
    res.json({
      orders,
      materials: materials.map((m) => ({
        id: m.id,
        name: m.name,
        quantity: Number(m.quantity),
        unit: m.unit,
        reorderThreshold: Number(m.reorder_threshold),
      })),
      messages: messages.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        subject: m.subject,
        message: m.message,
        createdAt: new Date(m.created_at).toISOString(),
      })),
      customerCount: Number(customerCount),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/orders/:id/status', requireAuth, requireAdmin, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const orderId = req.params.id;
    const status = req.body.orderStatus;
    if (!['Pending', 'Confirmed', 'Brewing', 'Out for Delivery', 'Delivered'].includes(status)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    const ord = rows[0];
    if (!ord) {
      await conn.rollback();
      return res.status(404).json({ error: 'Order not found.' });
    }
    let paymentStatus = ord.payment_status;
    let pointsAwarded = Boolean(ord.points_awarded);
    let stockDeducted = Boolean(ord.stock_deducted);
    let creditedUser = null;

    // Stock moves exactly once: taken when the order leaves "Pending" (confirmed after the call,
    // or delivered), and put back if an order is moved back to "Pending".
    if (status !== 'Pending' && !stockDeducted) {
      const [lines] = await conn.query(
        'SELECT product_id, SUM(quantity) AS qty FROM order_items WHERE order_id = ? GROUP BY product_id ORDER BY product_id',
        [orderId],
      );
      for (const line of lines) {
        const [pRows] = await conn.query('SELECT name, stock FROM products WHERE id = ? FOR UPDATE', [
          line.product_id,
        ]);
        const prod = pRows[0];
        if (!prod) continue; // product was removed from the menu
        if (Number(line.qty) > Number(prod.stock)) {
          await conn.rollback();
          return res.status(409).json({
            error: `Cannot confirm ${orderId}: not enough stock for ${prod.name} (needs ${line.qty}, available ${prod.stock}). Restock first.`,
          });
        }
        await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [
          Number(line.qty),
          line.product_id,
        ]);
      }
      stockDeducted = true;
    } else if (status === 'Pending' && stockDeducted) {
      const [lines] = await conn.query(
        'SELECT product_id, SUM(quantity) AS qty FROM order_items WHERE order_id = ? GROUP BY product_id',
        [orderId],
      );
      for (const line of lines) {
        await conn.query('UPDATE products SET stock = stock + ? WHERE id = ?', [
          Number(line.qty),
          line.product_id,
        ]);
      }
      stockDeducted = false;
    }

    if (status === 'Delivered') {
      if (ord.payment_method === 'COD') paymentStatus = 'Paid';
      if (!pointsAwarded && Number(ord.points_earned) > 0) {
        const ownerEmail = String(ord.user_email || ord.customer_email || '').toLowerCase();
        const [uRows] = await conn.query('SELECT * FROM users WHERE email = ? FOR UPDATE', [ownerEmail]);
        if (uRows[0]) {
          await conn.query(
            'UPDATE users SET loyalty_points = loyalty_points + ?, points_earned = points_earned + ? WHERE id = ?',
            [Number(ord.points_earned), Number(ord.points_earned), uRows[0].id],
          );
          creditedUser = uRows[0].name;
        }
        pointsAwarded = true;
      }
    }

    await conn.query(
      'UPDATE orders SET order_status = ?, payment_status = ?, points_awarded = ?, stock_deducted = ? WHERE id = ?',
      [status, paymentStatus, pointsAwarded ? 1 : 0, stockDeducted ? 1 : 0, orderId],
    );
    await conn.commit();
    const [prodRows] = await pool.query('SELECT * FROM products ORDER BY created_at ASC');
    res.json({
      ok: true,
      orderId,
      orderStatus: status,
      creditedUser,
      pointsEarned: Number(ord.points_earned),
      products: prodRows.map(mapProductRow),
    });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

app.post('/api/admin/products', requireAuth, requireAdmin, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const category = String(req.body.category || 'Signature').trim();
    const price = Math.max(100, Number(req.body.price || 500));
    const stock = Math.max(1, Number(req.body.stock || 50));
    if (name.length < 2) return res.status(400).json({ error: 'Product name required.' });

    const isFood = category === 'Bakery & Bites';
    const imgMap = {
      Espresso: './src/assets/images/coffee_espresso.jpg',
      'Hot Classics': './src/assets/images/coffee_latte.jpg',
      Signature: './src/assets/images/coffee_mocha.jpg',
      'Iced & Cold': './src/assets/images/coffee_cold_brew_dark.jpg',
      'Bakery & Bites': './src/assets/images/food_croissant.jpg',
    };
    const id = `prod-${Date.now()}`;
    const desc = isFood
      ? 'Freshly baked artisan treat from the OHO COFFE CO. kitchen.'
      : 'Small-batch artisanal roast handcrafted by OHO COFFE CO.';
    const notes = isFood ? 'Warm butter, toasted crumb' : 'Rich cocoa, toasted oak, caramel';
    const image = imgMap[category] || imgMap.Signature;

    await pool.query(
      `INSERT INTO products (id, name, description, price, category, is_food, stock, image, roast_level, caffeine_mg, tasting_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, name, desc, price, category, isFood ? 1 : 0, stock, image, isFood ? null : 'Medium-Dark', isFood ? null : 145, notes],
    );
    const [rows] = await pool.query('SELECT * FROM products WHERE id = ?', [id]);
    res.status(201).json(mapProductRow(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/products/:id/restock', requireAuth, requireAdmin, async (req, res) => {
  try {
    await pool.query('UPDATE products SET stock = stock + 20 WHERE id = ?', [req.params.id]);
    const [rows] = await pool.query('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Product not found.' });
    res.json(mapProductRow(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/products/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM products WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/materials/:id/restock', requireAuth, requireAdmin, async (req, res) => {
  try {
    await pool.query('UPDATE raw_materials SET quantity = ROUND(quantity + 10, 2) WHERE id = ?', [
      req.params.id,
    ]);
    const [rows] = await pool.query('SELECT * FROM raw_materials WHERE id = ?', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Material not found.' });
    const m = rows[0];
    res.json({
      id: m.id,
      name: m.name,
      quantity: Number(m.quantity),
      unit: m.unit,
      reorderThreshold: Number(m.reorder_threshold),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== STATIC FRONTEND ====================
const rootDir = path.resolve(__dirname, '..');
app.use(express.static(rootDir));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(rootDir, 'index.html'));
});

ensureSchemaAndSeed()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`OHO COFFE CO. server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize MySQL database & seed data:', err);
    process.exit(1);
  });
