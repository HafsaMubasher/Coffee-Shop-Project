CREATE DATABASE IF NOT EXISTS oho_coffee_co
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE oho_coffee_co;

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
);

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
);

CREATE TABLE IF NOT EXISTS raw_materials (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  quantity DECIMAL(10, 2) NOT NULL DEFAULT 0,
  unit VARCHAR(20) NOT NULL,
  reorder_threshold DECIMAL(10, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(32) PRIMARY KEY,
  user_email VARCHAR(160) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_email VARCHAR(160) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20) NOT NULL,
  subtotal INT NOT NULL,
  coupon_code VARCHAR(32) NULL,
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
);

CREATE TABLE IF NOT EXISTS order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id VARCHAR(32) NOT NULL,
  product_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_food TINYINT(1) NOT NULL DEFAULT 0,
  quantity INT NOT NULL,
  unit_price INT NOT NULL,
  line_total INT NOT NULL,
  customization_json TEXT NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reviews (
  id VARCHAR(64) PRIMARY KEY,
  order_id VARCHAR(32) NULL,
  name VARCHAR(120) NOT NULL,
  rating INT NOT NULL,
  quote TEXT NOT NULL,
  favorite VARCHAR(160) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS student_otps (
  uni_email VARCHAR(160) PRIMARY KEY,
  code VARCHAR(255) NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  last_sent_at BIGINT NOT NULL DEFAULT 0,
  verification_jti VARCHAR(64) NULL
);


-- =====================================================================
--  PART 2 - NEW TABLES + CONNECTIONS (added for the 15-table design)
--  Safe to run on a fresh database AND on an existing one (idempotent).
--  Run with the mysql client or MySQL Workbench (uses DELIMITER):
--      mysql -u root -p < server/schema.sql
--  The 9 tables above are unchanged except for the extra link columns
--  added below (user_id / coupon_id) and order_items.product_id, which
--  now allows NULL so a deleted product does not erase order history.
--  The app code does not need any change.
-- =====================================================================

SET SQL_SAFE_UPDATES = 0;

-- ---------------------------------------------------------------------
-- Helper procedures (dropped again at the end of this script)
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS fb_add_column;
DROP PROCEDURE IF EXISTS fb_add_index;
DROP PROCEDURE IF EXISTS fb_add_fk;

DELIMITER $$

CREATE PROCEDURE fb_add_column(IN t VARCHAR(64), IN c VARCHAR(64), IN ddl TEXT)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND COLUMN_NAME = c) THEN
    SET @fb_sql = CONCAT('ALTER TABLE `', t, '` ADD COLUMN `', c, '` ', ddl);
    PREPARE fb_stmt FROM @fb_sql;
    EXECUTE fb_stmt;
    DEALLOCATE PREPARE fb_stmt;
  END IF;
END$$

CREATE PROCEDURE fb_add_index(IN t VARCHAR(64), IN i VARCHAR(64), IN cols VARCHAR(255))
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND INDEX_NAME = i) THEN
    SET @fb_sql = CONCAT('ALTER TABLE `', t, '` ADD INDEX `', i, '` (', cols, ')');
    PREPARE fb_stmt FROM @fb_sql;
    EXECUTE fb_stmt;
    DEALLOCATE PREPARE fb_stmt;
  END IF;
END$$

CREATE PROCEDURE fb_add_fk(IN t VARCHAR(64), IN fk VARCHAR(64), IN ddl TEXT)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t
                   AND CONSTRAINT_NAME = fk AND CONSTRAINT_TYPE = 'FOREIGN KEY') THEN
    SET @fb_sql = CONCAT('ALTER TABLE `', t, '` ADD CONSTRAINT `', fk, '` ', ddl);
    PREPARE fb_stmt FROM @fb_sql;
    EXECUTE fb_stmt;
    DEALLOCATE PREPARE fb_stmt;
  END IF;
END$$

DELIMITER ;

-- ---------------------------------------------------------------------
-- 11. coupons  (replaces the hard-coded COUPONS list in data.js)
-- ---------------------------------------------------------------------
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
);

INSERT INTO coupons (code, title, description, discount_percentage, rule_label) VALUES
  ('FIRST20', 'First Order Privilege',
   '20% off your very first order on any Pakistani mobile number (uppercase code required).',
   20, '1st order per phone'),
  ('STUDENT10', 'Student Discount',
   '10% off every order once verified with your university email & OTP (uppercase code required).',
   10, 'Uni email + OTP')
ON DUPLICATE KEY UPDATE code = code;

-- ---------------------------------------------------------------------
-- 13. toppings  (replaces the hard-coded TOPPING_OPTIONS list in data.js)
--     raw_material_id links a topping to the stock item it consumes.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS toppings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  price INT NOT NULL DEFAULT 0,
  raw_material_id VARCHAR(64) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_toppings_raw_material FOREIGN KEY (raw_material_id)
    REFERENCES raw_materials(id) ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO toppings (name, price) VALUES
  ('Caramel Drizzle', 90),
  ('Vanilla Bean Syrup', 80),
  ('Roasted Hazelnut Shot', 90),
  ('Dark Chocolate Shavings', 100),
  ('Velvet Whipped Cream', 80),
  ('Cinnamon Nutmeg Dust', 50)
ON DUPLICATE KEY UPDATE name = name;

-- ---------------------------------------------------------------------
-- Link columns on the existing tables
-- ---------------------------------------------------------------------
-- orders -> users / coupons (the text columns user_email / coupon_code stay as they were)
CALL fb_add_column('orders', 'user_id', 'INT NULL AFTER user_email');
CALL fb_add_column('orders', 'coupon_id', 'INT NULL AFTER coupon_code');
CALL fb_add_index('orders', 'idx_orders_user_email', 'user_email');
CALL fb_add_index('orders', 'idx_orders_phone', 'phone');
CALL fb_add_fk('orders', 'fk_orders_user',
  'FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE');
CALL fb_add_fk('orders', 'fk_orders_coupon',
  'FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE SET NULL ON UPDATE CASCADE');

-- order_items -> products (nullable so deleting a product keeps the order history;
-- the item name / price are already stored on the row)
ALTER TABLE order_items MODIFY product_id VARCHAR(64) NULL;
UPDATE order_items SET product_id = NULL
  WHERE product_id IS NOT NULL AND product_id NOT IN (SELECT id FROM products);
CALL fb_add_fk('order_items', 'fk_order_items_product',
  'FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL ON UPDATE CASCADE');

-- reviews -> orders / users
UPDATE reviews SET order_id = NULL
  WHERE order_id IS NOT NULL AND order_id NOT IN (SELECT id FROM orders);
CALL fb_add_column('reviews', 'user_id', 'INT NULL AFTER order_id');
CALL fb_add_fk('reviews', 'fk_reviews_order',
  'FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL ON UPDATE CASCADE');
CALL fb_add_fk('reviews', 'fk_reviews_user',
  'FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE');

-- contact_messages -> users (set when the sender's email belongs to an account)
CALL fb_add_column('contact_messages', 'user_id', 'INT NULL AFTER email');
CALL fb_add_fk('contact_messages', 'fk_contact_user',
  'FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE');

-- users.uni_email index (student OTP lookups)
CALL fb_add_index('users', 'idx_users_uni_email', 'uni_email');

-- student_otps: hashed OTP length, attempt limit, resend cooldown, and single-use JTI tracking
ALTER TABLE student_otps MODIFY code VARCHAR(255) NOT NULL;
CALL fb_add_column('student_otps', 'attempts', 'INT NOT NULL DEFAULT 0 AFTER expires_at');
CALL fb_add_column('student_otps', 'last_sent_at', 'BIGINT NOT NULL DEFAULT 0 AFTER attempts');
CALL fb_add_column('student_otps', 'verification_jti', 'VARCHAR(64) NULL AFTER last_sent_at');

-- ---------------------------------------------------------------------
-- 15. payments  (one row per order, kept in sync by triggers below)
-- ---------------------------------------------------------------------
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
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_payments_order (order_id),
  INDEX idx_payments_status (status),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id)
    REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE
);

-- ---------------------------------------------------------------------
-- 9. cart_items  (a signed-in customer's saved cart)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cart_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  product_id VARCHAR(64) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_cart_user (user_id),
  CONSTRAINT chk_cart_quantity CHECK (quantity > 0),
  CONSTRAINT fk_cart_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_cart_product FOREIGN KEY (product_id)
    REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- ---------------------------------------------------------------------
-- 10. wishlist
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wishlist (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  product_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wishlist_user_product (user_id, product_id),
  CONSTRAINT fk_wishlist_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_wishlist_product FOREIGN KEY (product_id)
    REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- ---------------------------------------------------------------------
-- 12. coffee_customizations  (size / milk / temperature / sugar / extra shot)
--     Belongs to ONE order item or ONE cart item. For order items it is
--     filled automatically from order_items.customization_json.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS coffee_customizations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_item_id INT NULL,
  cart_item_id INT NULL,
  size VARCHAR(20) NOT NULL DEFAULT 'Medium',
  milk_type VARCHAR(20) NOT NULL DEFAULT 'Regular',
  temperature VARCHAR(20) NOT NULL DEFAULT 'Hot',
  sugar_level VARCHAR(30) NOT NULL DEFAULT 'Classic',
  extra_shot TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_custom_order_item (order_item_id),
  UNIQUE KEY uq_custom_cart_item (cart_item_id),
  CONSTRAINT fk_custom_order_item FOREIGN KEY (order_item_id)
    REFERENCES order_items(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_custom_cart_item FOREIGN KEY (cart_item_id)
    REFERENCES cart_items(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- ---------------------------------------------------------------------
-- 14. customization_toppings  (many-to-many: customization <-> topping)
--     topping_name / price are a snapshot so history survives topping edits.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customization_toppings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customization_id INT NOT NULL,
  topping_id INT NULL,
  topping_name VARCHAR(80) NOT NULL,
  price INT NOT NULL DEFAULT 0,
  INDEX idx_ct_customization (customization_id),
  CONSTRAINT fk_ct_customization FOREIGN KEY (customization_id)
    REFERENCES coffee_customizations(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_ct_topping FOREIGN KEY (topping_id)
    REFERENCES toppings(id) ON DELETE SET NULL ON UPDATE CASCADE
);

-- ---------------------------------------------------------------------
-- Triggers: keep the links filled in without touching the app code
-- ---------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_orders_bi;
DROP TRIGGER IF EXISTS trg_orders_ai;
DROP TRIGGER IF EXISTS trg_orders_au;
DROP TRIGGER IF EXISTS trg_users_ai;
DROP TRIGGER IF EXISTS trg_order_items_ai;
DROP TRIGGER IF EXISTS trg_reviews_bi;
DROP TRIGGER IF EXISTS trg_contact_messages_bi;
DROP TRIGGER IF EXISTS trg_raw_materials_ai;

DELIMITER $$

-- orders: fill user_id from user_email and coupon_id from coupon_code
CREATE TRIGGER trg_orders_bi BEFORE INSERT ON orders FOR EACH ROW
BEGIN
  IF NEW.user_id IS NULL THEN
    SET NEW.user_id = (SELECT id FROM users WHERE email = NEW.user_email LIMIT 1);
  END IF;
  IF NEW.coupon_id IS NULL AND NEW.coupon_code IS NOT NULL THEN
    SET NEW.coupon_id = (SELECT id FROM coupons WHERE code = NEW.coupon_code LIMIT 1);
  END IF;
END$$

-- orders: create the matching payment row
CREATE TRIGGER trg_orders_ai AFTER INSERT ON orders FOR EACH ROW
BEGIN
  INSERT INTO payments (order_id, user_id, method, amount, status, transaction_ref, paid_at, created_at)
  VALUES (NEW.id, NEW.user_id, NEW.payment_method, NEW.total_amount, NEW.payment_status,
          CONCAT(IF(NEW.payment_method = 'COD', 'COD-', 'TXN-'), NEW.id),
          IF(NEW.payment_status = 'Paid', COALESCE(NEW.created_at, NOW()), NULL),
          COALESCE(NEW.created_at, NOW()));
END$$

-- orders: keep the payment row in sync (e.g. COD becomes Paid on confirmation)
CREATE TRIGGER trg_orders_au AFTER UPDATE ON orders FOR EACH ROW
BEGIN
  IF NOT (NEW.payment_status <=> OLD.payment_status)
     OR NOT (NEW.total_amount <=> OLD.total_amount)
     OR NOT (NEW.payment_method <=> OLD.payment_method)
     OR NOT (NEW.user_id <=> OLD.user_id) THEN
    UPDATE payments
       SET user_id = NEW.user_id,
           method = NEW.payment_method,
           amount = NEW.total_amount,
           status = NEW.payment_status,
           paid_at = IF(NEW.payment_status = 'Paid', COALESCE(paid_at, NOW()), NULL)
     WHERE order_id = NEW.id;
  END IF;
END$$

-- users: attach earlier orders placed with this email
CREATE TRIGGER trg_users_ai AFTER INSERT ON users FOR EACH ROW
BEGIN
  UPDATE orders SET user_id = NEW.id WHERE user_id IS NULL AND user_email = NEW.email;
END$$

-- order_items: copy the customization JSON into coffee_customizations + customization_toppings
CREATE TRIGGER trg_order_items_ai AFTER INSERT ON order_items FOR EACH ROW
BEGIN
  DECLARE j TEXT;
  IF NEW.is_food = 0 THEN
    SET j = IF(JSON_VALID(NEW.customization_json), NEW.customization_json, '{}');

    INSERT INTO coffee_customizations (order_item_id, size, milk_type, temperature, sugar_level, extra_shot)
    VALUES (NEW.id,
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(j, '$.size')), 'Medium'),
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(j, '$.milkType')), 'Regular'),
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(j, '$.temperature')), 'Hot'),
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(j, '$.sugarLevel')), 'Classic'),
            IF(JSON_UNQUOTE(JSON_EXTRACT(j, '$.extraShot')) = 'true', 1, 0));

    INSERT INTO customization_toppings (customization_id, topping_id, topping_name, price)
    SELECT cc.id, t.id, t.name, t.price
      FROM coffee_customizations cc
      JOIN (SELECT 0 AS i UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
            UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7
            UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11) n
        ON n.i < COALESCE(JSON_LENGTH(j, '$.toppings'), 0)
      JOIN toppings t
        ON t.name = CONVERT(JSON_UNQUOTE(JSON_EXTRACT(j, CONCAT('$.toppings[', n.i, ']'))) USING utf8mb4) COLLATE utf8mb4_unicode_ci
     WHERE cc.order_item_id = NEW.id;
  END IF;
END$$

-- reviews: ignore an unknown order id (keeps the old behaviour) and copy the order's user
CREATE TRIGGER trg_reviews_bi BEFORE INSERT ON reviews FOR EACH ROW
BEGIN
  IF NEW.order_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM orders WHERE id = NEW.order_id) THEN
    SET NEW.order_id = NULL;
  END IF;
  IF NEW.order_id IS NOT NULL AND NEW.user_id IS NULL THEN
    SET NEW.user_id = (SELECT user_id FROM orders WHERE id = NEW.order_id LIMIT 1);
  END IF;
END$$

-- contact_messages: link to the account that owns the email, if any
CREATE TRIGGER trg_contact_messages_bi BEFORE INSERT ON contact_messages FOR EACH ROW
BEGIN
  IF NEW.user_id IS NULL THEN
    SET NEW.user_id = (SELECT id FROM users WHERE email = NEW.email LIMIT 1);
  END IF;
END$$

-- raw_materials: when the app seeds its stock list, link the matching toppings
CREATE TRIGGER trg_raw_materials_ai AFTER INSERT ON raw_materials FOR EACH ROW
BEGIN
  UPDATE toppings SET raw_material_id = NEW.id
   WHERE raw_material_id IS NULL
     AND ((NEW.id = 'mat-caramel' AND name = 'Caramel Drizzle')
       OR (NEW.id = 'mat-vanilla' AND name = 'Vanilla Bean Syrup')
       OR (NEW.id = 'mat-cocoa'   AND name = 'Dark Chocolate Shavings'));
END$$

DELIMITER ;

-- ---------------------------------------------------------------------
-- Back-fill rows that already existed before this script ran
-- ---------------------------------------------------------------------
UPDATE orders o JOIN users u ON u.email = o.user_email
   SET o.user_id = u.id WHERE o.user_id IS NULL;

UPDATE orders o JOIN coupons c ON c.code = o.coupon_code
   SET o.coupon_id = c.id WHERE o.coupon_id IS NULL;

UPDATE reviews r JOIN orders o ON o.id = r.order_id
   SET r.user_id = o.user_id WHERE r.user_id IS NULL;

UPDATE contact_messages m JOIN users u ON u.email = m.email
   SET m.user_id = u.id WHERE m.user_id IS NULL;

UPDATE toppings t JOIN raw_materials m
    ON (t.name = 'Caramel Drizzle' AND m.id = 'mat-caramel')
    OR (t.name = 'Vanilla Bean Syrup' AND m.id = 'mat-vanilla')
    OR (t.name = 'Dark Chocolate Shavings' AND m.id = 'mat-cocoa')
   SET t.raw_material_id = m.id WHERE t.raw_material_id IS NULL;

INSERT INTO payments (order_id, user_id, method, amount, status, transaction_ref, paid_at, created_at)
SELECT o.id, o.user_id, o.payment_method, o.total_amount, o.payment_status,
       CONCAT(IF(o.payment_method = 'COD', 'COD-', 'TXN-'), o.id),
       IF(o.payment_status = 'Paid', o.created_at, NULL), o.created_at
  FROM orders o
 WHERE NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id);

INSERT INTO coffee_customizations (order_item_id, size, milk_type, temperature, sugar_level, extra_shot)
SELECT oi.id,
       COALESCE(JSON_UNQUOTE(JSON_EXTRACT(x.j, '$.size')), 'Medium'),
       COALESCE(JSON_UNQUOTE(JSON_EXTRACT(x.j, '$.milkType')), 'Regular'),
       COALESCE(JSON_UNQUOTE(JSON_EXTRACT(x.j, '$.temperature')), 'Hot'),
       COALESCE(JSON_UNQUOTE(JSON_EXTRACT(x.j, '$.sugarLevel')), 'Classic'),
       IF(JSON_UNQUOTE(JSON_EXTRACT(x.j, '$.extraShot')) = 'true', 1, 0)
  FROM order_items oi
  JOIN (SELECT id, IF(JSON_VALID(customization_json), customization_json, '{}') AS j
          FROM order_items) x ON x.id = oi.id
 WHERE oi.is_food = 0
   AND NOT EXISTS (SELECT 1 FROM coffee_customizations cc WHERE cc.order_item_id = oi.id);

INSERT INTO customization_toppings (customization_id, topping_id, topping_name, price)
SELECT cc.id, t.id, t.name, t.price
  FROM coffee_customizations cc
  JOIN (SELECT id, IF(JSON_VALID(customization_json), customization_json, '{}') AS j
          FROM order_items) x ON x.id = cc.order_item_id
  JOIN (SELECT 0 AS i UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
        UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7
        UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11) n
    ON n.i < COALESCE(JSON_LENGTH(x.j, '$.toppings'), 0)
  JOIN toppings t
    ON t.name = CONVERT(JSON_UNQUOTE(JSON_EXTRACT(x.j, CONCAT('$.toppings[', n.i, ']'))) USING utf8mb4) COLLATE utf8mb4_unicode_ci
 WHERE NOT EXISTS (SELECT 1 FROM customization_toppings ct WHERE ct.customization_id = cc.id);

-- ---------------------------------------------------------------------
-- Clean up helpers
-- ---------------------------------------------------------------------
DROP PROCEDURE IF EXISTS fb_add_column;
DROP PROCEDURE IF EXISTS fb_add_index;
DROP PROCEDURE IF EXISTS fb_add_fk;
SET SQL_SAFE_UPDATES = 1;
