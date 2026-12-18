import "dotenv/config";
import { pool } from "../src/db.js";

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  return rows.length > 0;
}
async function constraintExists(table, name) {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    [table, name],
  );
  return rows.length > 0;
}

/* ---- Brands and categories ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS brands (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  name_ta VARCHAR(100) NULL,
  tagline VARCHAR(200) NULL,
  description VARCHAR(1000) NULL,
  display_order INT UNSIGNED NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

await pool.query(`CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  name_ta VARCHAR(100) NULL,
  slug VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(1000) NULL,
  display_order INT UNSIGNED NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

if (!(await columnExists("products", "brand_id"))) {
  await pool.query(
    "ALTER TABLE products ADD COLUMN brand_id INT UNSIGNED NULL",
  );
}
if (!(await columnExists("products", "category_id"))) {
  await pool.query(
    "ALTER TABLE products ADD COLUMN category_id INT UNSIGNED NULL",
  );
}
if (!(await constraintExists("products", "fk_products_brand"))) {
  await pool.query(
    "ALTER TABLE products ADD CONSTRAINT fk_products_brand FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE SET NULL",
  );
}
if (!(await constraintExists("products", "fk_products_category"))) {
  await pool.query(
    "ALTER TABLE products ADD CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL",
  );
}

// Starting data. INSERT IGNORE means it never overwrites edits made in the admin.
await pool.query(
  `INSERT IGNORE INTO brands (name, name_ta, tagline, display_order)
   VALUES ('Kili', 'கிளி', 'Pure and natural wheat product', 1)`,
);
await pool.query(
  `INSERT IGNORE INTO categories (name, name_ta, slug, display_order) VALUES
   ('Maida', 'மைதா மாவு', 'maida', 1),
   ('Rava (Sooji)', 'ரவை', 'rava', 2)`,
);

// Link the existing products.
await pool.query(
  `UPDATE products p JOIN brands b ON b.name = p.brand SET p.brand_id = b.id WHERE p.brand_id IS NULL`,
);
await pool.query(
  `UPDATE products p JOIN categories c ON c.slug = 'maida' SET p.category_id = c.id
   WHERE p.category_id IS NULL AND p.slug LIKE '%maida%'`,
);
await pool.query(
  `UPDATE products p JOIN categories c ON c.slug = 'rava' SET p.category_id = c.id
   WHERE p.category_id IS NULL AND p.slug LIKE '%rava%'`,
);
/* ---- Careers ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS job_openings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  title_ta VARCHAR(150) NULL,
  department VARCHAR(100) NULL,
  location VARCHAR(100) NULL,
  job_type ENUM('Full-time','Part-time','Contract','Internship') NOT NULL DEFAULT 'Full-time',
  experience VARCHAR(50) NULL,
  openings INT UNSIGNED NOT NULL DEFAULT 1,
  salary VARCHAR(100) NULL,
  overview TEXT NULL,
  overview_ta TEXT NULL,
  responsibilities TEXT NULL,
  responsibilities_ta TEXT NULL,
  requirements TEXT NULL,
  requirements_ta TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

await pool.query(`CREATE TABLE IF NOT EXISTS job_applications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(190) NOT NULL,
  phone VARCHAR(20) NULL,
  message TEXT NULL,
  status ENUM('new','reviewed','shortlisted','rejected') NOT NULL DEFAULT 'new',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_app_job (job_id),
  FOREIGN KEY (job_id) REFERENCES job_openings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

/* ---- Payment method on orders ---- */
if (!(await columnExists("orders", "payment_method"))) {
  await pool.query(
    "ALTER TABLE orders ADD COLUMN payment_method VARCHAR(10) NOT NULL DEFAULT 'online'",
  );
}

/* ---- States master ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS states (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(10) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

/* ---- Couriers master ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS couriers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  address VARCHAR(300) NOT NULL,
  state_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_couriers_state FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

/* ---- Delivery master ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS deliveries (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  state_id INT UNSIGNED NOT NULL,
  delivery_type ENUM('Air','Road') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_deliveries_state FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

/* ---- Delivery and courier mapping (rates) ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS delivery_courier_rates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  delivery_id INT UNSIGNED NOT NULL,
  courier_id INT UNSIGNED NOT NULL,
  state_id INT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  rate_per_kg DECIMAL(10,2) NOT NULL,
  min_rate DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_rate_lookup (delivery_id, courier_id, state_id, start_date, end_date),
  CONSTRAINT fk_rates_delivery FOREIGN KEY (delivery_id) REFERENCES deliveries(id) ON DELETE RESTRICT,
  CONSTRAINT fk_rates_courier FOREIGN KEY (courier_id) REFERENCES couriers(id) ON DELETE RESTRICT,
  CONSTRAINT fk_rates_state FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

/* ---- Special coupons master ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS special_coupons (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  product_id INT UNSIGNED NOT NULL,
  state_id INT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  discount_type ENUM('percent','fixed') NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_coupons_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  CONSTRAINT fk_coupons_state FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

/* ---- Order totals: discount, delivery and state ---- */
const orderColumns = [
  ["shipping_fee", "DECIMAL(10,2) NOT NULL DEFAULT 0"],
  ["discount", "DECIMAL(10,2) NOT NULL DEFAULT 0"],
  ["coupon_code", "VARCHAR(30) NULL"],
  ["state_id", "INT UNSIGNED NULL"],
  ["delivery_id", "INT UNSIGNED NULL"],
  ["courier_id", "INT UNSIGNED NULL"],
  ["delivery_type", "VARCHAR(10) NULL"],
  ["weight_kg", "INT UNSIGNED NULL"],
];
for (const [name, def] of orderColumns) {
  if (!(await columnExists("orders", name))) {
    await pool.query(`ALTER TABLE orders ADD COLUMN ${name} ${def}`);
  }
}

/* ---- Coupons per product line: each pack line keeps its own coupon and discount ---- */
const itemColumns = [
  ["coupon_code", "VARCHAR(30) NULL"],
  ["discount", "DECIMAL(10,2) NOT NULL DEFAULT 0"],
];
for (const [name, def] of itemColumns) {
  if (!(await columnExists("order_items", name))) {
    await pool.query(`ALTER TABLE order_items ADD COLUMN ${name} ${def}`);
  }
}
// An order can use several coupon codes now, stored together as "CODE1, CODE2".
await pool.query("ALTER TABLE orders MODIFY COLUMN coupon_code VARCHAR(400) NULL");

/* ---- Pack sizes as decimals, so 500 g and 250 g can be stored (0.5 and 0.25 kg) ---- */
const sizeColumns = [
  ["product_packs", "size_kg", "DECIMAL(8,3) NOT NULL"],
  ["order_items", "size_kg", "DECIMAL(8,3) NOT NULL"],
  ["orders", "weight_kg", "DECIMAL(10,3) NULL"],
];
for (const [table, column, def] of sizeColumns) {
  const [[c]] = await pool.query(
    `SELECT DATA_TYPE AS t FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (c && c.t !== "decimal") {
    await pool.query(`ALTER TABLE ${table} MODIFY COLUMN ${column} ${def}`);
  }
}

/* ---- Coupons: all products or one product, and an optional pack size ---- */
const [[cp]] = await pool.query(
  `SELECT IS_NULLABLE AS n FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'special_coupons' AND COLUMN_NAME = 'product_id'`,
);
if (cp && cp.n === "NO") {
  // empty (NULL) product = the coupon works on all products
  await pool.query(
    "ALTER TABLE special_coupons MODIFY COLUMN product_id INT UNSIGNED NULL",
  );
}
if (!(await columnExists("special_coupons", "size_kg"))) {
  // empty (NULL) size = the coupon works on all sizes of the product
  await pool.query(
    "ALTER TABLE special_coupons ADD COLUMN size_kg DECIMAL(8,3) NULL",
  );
}

/* ---- Pincode prefixes: the first three digits of the pincodes we deliver to ---- */
await pool.query(`CREATE TABLE IF NOT EXISTS pincode_prefixes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prefix CHAR(3) NOT NULL UNIQUE,
  state_id INT UNSIGNED NOT NULL,
  area VARCHAR(100) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pincodes_state FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

console.log("Migration finished");
await pool.end();
