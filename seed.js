const fs = require('fs');
const path = require('path');
const vm = require('vm');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const { pool, DB_CONFIG } = require('./db');

function loadSharedData() {
  const dataPath = path.resolve(__dirname, '../src/js/data.js');
  const code = fs.readFileSync(dataPath, 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.OhoData;
}

async function ensureColumn(tableName, columnName, alterSql) {
  const [cols] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [columnName]);
  if (cols.length === 0) {
    await pool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN ${alterSql}`);
  }
}

async function initializeDatabaseSchema() {
  const dbName = String(DB_CONFIG.database || '').trim();
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
    throw new Error('Invalid DB_NAME configuration.');
  }

    const bootstrapConn = await mysql.createConnection({
        host: DB_CONFIG.host,
        port: DB_CONFIG.port,
        user: DB_CONFIG.user,
        password: DB_CONFIG.password,
        allowPublicKeyRetrieval: true,
    });
  try {
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await bootstrapConn.end();
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
      loyalty_points INT NOT NULL DEFAULT 0,
      points_earned INT NOT NULL DEFAULT 0,
      points_used INT NOT NULL DEFAULT 0,
      is_verified_student TINYINT(1) NOT NULL DEFAULT 0,
      uni_email VARCHAR(160) NOT NULL DEFAULT '',
      phone VARCHAR(20) NOT NULL DEFAULT '',
      address VARCHAR(255) NOT NULL DEFAULT '',
      city VARCHAR(100) NOT NULL DEFAULT '',
      postal_code VARCHAR(20) NOT NULL DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      description TEXT NOT NULL,
      price INT NOT NULL,
      category VARCHAR(64) NOT NULL,
      is_food TINYINT(1) NOT NULL DEFAULT 0,
      stock INT NOT NULL DEFAULT 0,
      image VARCHAR(255) NOT NULL,
      badge VARCHAR(64) NULL,
      featured TINYINT(1) NOT NULL DEFAULT 0,
      roast_level VARCHAR(64) NULL,
      caffeine_mg INT NULL,
      tasting_notes VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS raw_materials (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      quantity DECIMAL(10, 2) NOT NULL DEFAULT 0,
      unit VARCHAR(20) NOT NULL,
      reorder_threshold DECIMAL(10, 2) NOT NULL DEFAULT 0
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS coupons (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(32) NOT NULL UNIQUE,
      title VARCHAR(120) NOT NULL,
      description VARCHAR(255) NOT NULL DEFAULT '',
      discount_percentage INT NOT NULL,
      rule_label VARCHAR(80) NOT NULL DEFAULT '',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      starts_at TIMESTAMP NULL DEFAULT NULL,
      expires_at TIMESTAMP NULL DEFAULT NULL,
      usage_limit INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS toppings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(80) NOT NULL UNIQUE,
      price INT NOT NULL DEFAULT 0,
      raw_material_id VARCHAR(64) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id VARCHAR(32) PRIMARY KEY,
      user_email VARCHAR(160) NOT NULL,
      user_id INT NULL,
      customer_name VARCHAR(120) NOT NULL,
      customer_email VARCHAR(160) NOT NULL,
      phone VARCHAR(20) NOT NULL,
      address VARCHAR(255) NOT NULL,
      city VARCHAR(100) NOT NULL,
      postal_code VARCHAR(20) NOT NULL,
      subtotal INT NOT NULL,
      coupon_code VARCHAR(32) NULL,
      coupon_id INT NULL,
      coupon_discount INT NOT NULL DEFAULT 0,
      loyalty_discount INT NOT NULL DEFAULT 0,
      loyalty_points_used INT NOT NULL DEFAULT 0,
      delivery_charge INT NOT NULL DEFAULT 0,
      tax_rate DECIMAL(4, 2) NOT NULL,
      tax_amount INT NOT NULL,
      total_amount INT NOT NULL,
      payment_method ENUM('ONLINE', 'COD') NOT NULL,
      payment_status ENUM('Paid', 'Pending') NOT NULL,
      order_status ENUM('Pending', 'Confirmed', 'Brewing', 'Out for Delivery', 'Delivered') NOT NULL DEFAULT 'Pending',
      points_earned INT NOT NULL DEFAULT 0,
      points_awarded TINYINT(1) NOT NULL DEFAULT 0,
      stock_deducted TINYINT(1) NOT NULL DEFAULT 0,
      review_submitted TINYINT(1) NOT NULL DEFAULT 0,
      review_prompt_dismissed TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id VARCHAR(32) NOT NULL,
      product_id VARCHAR(64) NULL,
      name VARCHAR(120) NOT NULL,
      is_food TINYINT(1) NOT NULL DEFAULT 0,
      quantity INT NOT NULL,
      unit_price INT NOT NULL,
      line_total INT NOT NULL,
      customization_json TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS reviews (
      id VARCHAR(64) PRIMARY KEY,
      order_id VARCHAR(32) NULL,
      user_id INT NULL,
      name VARCHAR(120) NOT NULL,
      rating INT NOT NULL,
      quote TEXT NOT NULL,
      favorite VARCHAR(160) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL,
      user_id INT NULL,
      subject VARCHAR(200) NOT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_otps (
      uni_email VARCHAR(160) PRIMARY KEY,
      code VARCHAR(255) NOT NULL,
      expires_at BIGINT NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      last_sent_at BIGINT NOT NULL DEFAULT 0,
      verification_jti VARCHAR(64) NULL
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id VARCHAR(32) NOT NULL,
      user_id INT NULL,
      method ENUM('ONLINE', 'COD') NOT NULL,
      amount INT NOT NULL,
      status ENUM('Pending', 'Paid', 'Failed', 'Refunded') NOT NULL DEFAULT 'Pending',
      transaction_ref VARCHAR(64) NULL,
      card_last4 CHAR(4) NULL,
      paid_at TIMESTAMP NULL DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS cart_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      product_id VARCHAR(64) NOT NULL,
      quantity INT NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS wishlist (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      product_id VARCHAR(64) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_wishlist_user_product (user_id, product_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS coffee_customizations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_item_id INT NULL,
      cart_item_id INT NULL,
      size VARCHAR(20) NOT NULL DEFAULT 'Medium',
      milk_type VARCHAR(20) NOT NULL DEFAULT 'Regular',
      temperature VARCHAR(20) NOT NULL DEFAULT 'Hot',
      sugar_level VARCHAR(30) NOT NULL DEFAULT 'Classic',
      extra_shot TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS customization_toppings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      customization_id INT NOT NULL,
      topping_id INT NULL,
      topping_name VARCHAR(80) NOT NULL,
      price INT NOT NULL DEFAULT 0
    )
  `);

  // Order confirmation flow & relational link columns (idempotent for older DBs)
  await pool.query(
    `ALTER TABLE orders MODIFY order_status
       ENUM('Pending', 'Confirmed', 'Brewing', 'Out for Delivery', 'Delivered') NOT NULL DEFAULT 'Pending'`,
  );
  await ensureColumn('orders', 'user_id', 'INT NULL AFTER user_email');
  await ensureColumn('orders', 'coupon_id', 'INT NULL AFTER coupon_code');
  const [stockCol] = await pool.query(`SHOW COLUMNS FROM orders LIKE 'stock_deducted'`);
  if (stockCol.length === 0) {
    await pool.query(
      'ALTER TABLE orders ADD COLUMN stock_deducted TINYINT(1) NOT NULL DEFAULT 0 AFTER points_awarded',
    );
    // Orders created before this change already had their stock taken at placement.
    await pool.query('UPDATE orders SET stock_deducted = 1');
  }
  await ensureColumn('reviews', 'user_id', 'INT NULL AFTER order_id');
  await ensureColumn('contact_messages', 'user_id', 'INT NULL AFTER email');

  // Student OTP security: hashed code storage, attempt limits, resend cooldown, and single-use JTI.
  await pool.query('ALTER TABLE student_otps MODIFY code VARCHAR(255) NOT NULL');
  await ensureColumn('student_otps', 'attempts', 'INT NOT NULL DEFAULT 0 AFTER expires_at');
  await ensureColumn('student_otps', 'last_sent_at', 'BIGINT NOT NULL DEFAULT 0 AFTER attempts');
  await ensureColumn('student_otps', 'verification_jti', 'VARCHAR(64) NULL AFTER last_sent_at');
}

async function ensureSchemaAndSeed() {
  const data = loadSharedData();

  // Seed admin user if missing (password provided via ADMIN_PASSWORD environment variable)
  const [adminRows] = await pool.query('SELECT id FROM users WHERE email = ?', [
    data.ADMIN_ACCOUNT_CONFIG.email,
  ]);
  if (adminRows.length === 0) {
    const adminPassword = String(process.env.ADMIN_PASSWORD || '').trim();
    if (!adminPassword) {
      throw new Error(
        'Missing required environment variable: ADMIN_PASSWORD. Set ADMIN_PASSWORD in your environment or .env file to seed the initial administrator account.',
      );
    }
    const hash = await bcrypt.hash(adminPassword, 10);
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

module.exports = { loadSharedData, initializeDatabaseSchema, ensureSchemaAndSeed };
