const fs = require('fs');
const path = require('path');
const vm = require('vm');
const bcrypt = require('bcryptjs');
const { pool } = require('./db');

function loadSharedData() {
  const dataPath = path.resolve(__dirname, '../src/js/data.js');
  const code = fs.readFileSync(dataPath, 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.OhoData;
}

async function ensureSchemaAndSeed() {
  const data = loadSharedData();

  // Order confirmation flow: add the "Confirmed" status and a flag that records whether an
  // order's stock has already been deducted. Safe to run on every start.
  await pool.query(
    `ALTER TABLE orders MODIFY order_status
       ENUM('Pending', 'Confirmed', 'Brewing', 'Out for Delivery', 'Delivered') NOT NULL DEFAULT 'Pending'`,
  );
  const [stockCol] = await pool.query(`SHOW COLUMNS FROM orders LIKE 'stock_deducted'`);
  if (stockCol.length === 0) {
    await pool.query(
      'ALTER TABLE orders ADD COLUMN stock_deducted TINYINT(1) NOT NULL DEFAULT 0 AFTER points_awarded',
    );
    // Orders created before this change already had their stock taken at placement.
    await pool.query('UPDATE orders SET stock_deducted = 1');
  }

  // Seed admin user if missing
  const [adminRows] = await pool.query('SELECT id FROM users WHERE email = ?', [
    data.ADMIN_ACCOUNT_CONFIG.email,
  ]);
  if (adminRows.length === 0) {
    const hash = await bcrypt.hash('OhoAdmin@2026!', 10);
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')`,
      [data.ADMIN_ACCOUNT_CONFIG.name, data.ADMIN_ACCOUNT_CONFIG.email, hash],
    );
  }

  // Seed products if empty
  const [[{ prodCount }]] = await pool.query('SELECT COUNT(*) AS prodCount FROM products');
  if (prodCount === 0) {
    for (const p of data.INITIAL_PRODUCTS) {
      await pool.query(
        `INSERT INTO products
          (id, name, description, price, category, is_food, stock, image, badge, featured, roast_level, caffeine_mg, tasting_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.id,
          p.name,
          p.description,
          p.price,
          p.category,
          p.isFood ? 1 : 0,
          p.stock,
          p.image,
          p.badge || null,
          p.featured ? 1 : 0,
          p.roastLevel || null,
          p.caffeineMg || null,
          p.tastingNotes || null,
        ],
      );
    }
  }

  // Seed raw materials if empty
  const [[{ matCount }]] = await pool.query('SELECT COUNT(*) AS matCount FROM raw_materials');
  if (matCount === 0) {
    for (const m of data.INITIAL_RAW_MATERIALS) {
      await pool.query(
        `INSERT INTO raw_materials (id, name, quantity, unit, reorder_threshold) VALUES (?, ?, ?, ?, ?)`,
        [m.id, m.name, m.quantity, m.unit, m.reorderThreshold],
      );
    }
  }

  // Seed coupons if empty
  const [[{ couponCount }]] = await pool.query('SELECT COUNT(*) AS couponCount FROM coupons');
  if (couponCount === 0) {
    for (const c of data.COUPONS) {
      await pool.query(
        `INSERT INTO coupons (code, title, description, discount_percentage, rule_label)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE code = code`,
        [c.code, c.title, c.description || '', c.discountPercentage, c.ruleLabel || ''],
      );
    }
  }

  // Seed toppings if empty and link matching raw materials
  const [[{ toppingCount }]] = await pool.query('SELECT COUNT(*) AS toppingCount FROM toppings');
  if (toppingCount === 0) {
    for (const t of data.TOPPING_OPTIONS) {
      await pool.query(
        `INSERT INTO toppings (name, price) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE name = name`,
        [t.name, t.price],
      );
    }
  }
  await pool.query(
    `UPDATE toppings t
     JOIN raw_materials m
       ON (t.name = 'Caramel Drizzle' AND m.id = 'mat-caramel')
       OR (t.name = 'Vanilla Bean Syrup' AND m.id = 'mat-vanilla')
       OR (t.name = 'Dark Chocolate Shavings' AND m.id = 'mat-cocoa')
     SET t.raw_material_id = m.id
     WHERE t.raw_material_id IS NULL`,
  );

  // Seed initial orders if empty
  const [[{ ordCount }]] = await pool.query('SELECT COUNT(*) AS ordCount FROM orders');
  if (ordCount === 0) {
    for (const o of data.INITIAL_ORDERS) {
      await pool.query(
        `INSERT INTO orders
          (id, user_email, customer_name, customer_email, phone, address, city, postal_code,
           subtotal, coupon_code, coupon_discount, loyalty_discount, loyalty_points_used,
           delivery_charge, tax_rate, tax_amount, total_amount, payment_method, payment_status,
           order_status, points_earned, points_awarded, review_submitted, review_prompt_dismissed, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          o.id,
          o.customerEmail,
          o.customerName,
          o.customerEmail,
          o.delivery.phone,
          o.delivery.address,
          o.delivery.city,
          o.delivery.postalCode,
          o.subtotal,
          o.couponCode,
          o.couponDiscount,
          o.loyaltyDiscount,
          o.loyaltyPointsUsed || 0,
          o.deliveryCharge,
          o.taxRate,
          o.taxAmount,
          o.totalAmount,
          o.paymentMethod,
          o.paymentStatus,
          o.orderStatus,
          o.pointsEarned,
          o.pointsAwarded ? 1 : 0,
          o.reviewSubmitted ? 1 : 0,
          o.reviewPromptDismissed ? 1 : 0,
          new Date(o.createdAt),
        ],
      );
      for (const item of o.items) {
        await pool.query(
          `INSERT INTO order_items (order_id, product_id, name, is_food, quantity, unit_price, line_total, customization_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            o.id,
            item.productId,
            item.name,
            item.isFood ? 1 : 0,
            item.quantity,
            item.unitPrice,
            item.lineTotal,
            JSON.stringify(item.customization || {}),
          ],
        );
      }
    }
    // Seeded demo orders are already reflected in the seeded product stock.
    await pool.query('UPDATE orders SET stock_deducted = 1');
  }

  // Seed initial reviews if empty
  const [[{ revCount }]] = await pool.query('SELECT COUNT(*) AS revCount FROM reviews');
  if (revCount === 0) {
    for (const r of data.TESTIMONIALS) {
      await pool.query(
        `INSERT INTO reviews (id, order_id, name, rating, quote, favorite, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [r.id, r.orderId || null, r.name, r.rating, r.quote, r.favorite, new Date(r.createdAt)],
      );
    }
  }

  return data;
}

module.exports = { loadSharedData, ensureSchemaAndSeed };
