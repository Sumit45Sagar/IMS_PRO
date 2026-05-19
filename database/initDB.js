const db = require("./db");

function ensureColumn(table, column, definition) {
  db.all(`PRAGMA table_info(${table})`, [], (err, rows) => {
    if (err) {
      console.error(`Failed to inspect ${table} schema:`, err.message);
      return;
    }

    const hasColumn = rows.some((r) => r.name === column);
    if (hasColumn) return;

    db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`, (alterErr) => {
      if (alterErr) {
        console.error(`Failed to add ${column} to ${table}:`, alterErr.message);
      }
    });
  });
}

function initDB() {
  db.serialize(() => {
    // Products Table
    db.run(`
      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT,
        price REAL,
        quantity INTEGER DEFAULT 0,
        gst_rate INTEGER DEFAULT 0,
        hsn_code TEXT,
        color TEXT
      )
    `);
    
    // Transactions Table
    db.run(`
      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER,
        type TEXT,
        quantity INTEGER,
        date DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(product_id) REFERENCES products(id)
      )
    `);

    db.run(`
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    phone TEXT,
        address TEXT,
        address_line1 TEXT,
        address_line2 TEXT,
        state TEXT,
        code TEXT,
        gstin TEXT
  )
`);

    db.run(`
  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    transport_mode TEXT,
    vehicle_no TEXT,
    place_of_supply TEXT,
    date_of_supply TEXT,
    invoice_no TEXT,
    invoice_sequence INTEGER,
    date DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(customer_id) REFERENCES customers(id)
  )
`);

    db.run(`
  CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER,
    product_id INTEGER,
    quantity INTEGER,
    price REAL,
    total REAL,
    FOREIGN KEY(sale_id) REFERENCES sales(id)
  )
`);

  db.run(`
  CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_name TEXT,
    invoice_no TEXT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS purchase_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER,
    product_id INTEGER,
    quantity INTEGER,
    price REAL,
    gst_rate INTEGER,
    total REAL,
    FOREIGN KEY(purchase_id) REFERENCES purchases(id)
  )
`);

    db.run(`
  CREATE TABLE IF NOT EXISTS raw_materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    category TEXT,
    unit TEXT,
    quantity REAL DEFAULT 0,
    gst_rate REAL DEFAULT 0
  )
`);

    db.run(`
  CREATE TABLE IF NOT EXISTS raw_purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_name TEXT,
    invoice_no TEXT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

    db.run(`
  CREATE TABLE IF NOT EXISTS raw_purchase_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    raw_purchase_id INTEGER,
    material_id INTEGER,
    quantity REAL,
    price REAL,
    gst_rate REAL,
    igst_rate REAL DEFAULT 0,
    total REAL,
    FOREIGN KEY(raw_purchase_id) REFERENCES raw_purchases(id),
    FOREIGN KEY(material_id) REFERENCES raw_materials(id)
  )
`);

    // Backward-compatible migration: store tax snapshot per sold item.
    ensureColumn("sale_items", "gst_rate", "REAL DEFAULT 0");
    ensureColumn("sale_items", "gst_amount", "REAL DEFAULT 0");
    ensureColumn("sale_items", "cgst", "REAL DEFAULT 0");
    ensureColumn("sale_items", "sgst", "REAL DEFAULT 0");
    ensureColumn("sale_items", "total_with_tax", "REAL DEFAULT 0");

    // Backward-compatible migration: richer customer details.
    ensureColumn("customers", "address_line1", "TEXT");
    ensureColumn("customers", "address_line2", "TEXT");
    ensureColumn("customers", "state", "TEXT");
    ensureColumn("customers", "code", "TEXT");
    ensureColumn("customers", "gstin", "TEXT");

    // Backward-compatible migration: IGST support for raw purchase items.
    ensureColumn("raw_purchase_items", "igst_rate", "REAL DEFAULT 0");

    // Backward-compatible migration: transport details in sales.
    ensureColumn("sales", "transport_mode", "TEXT");
    ensureColumn("sales", "vehicle_no", "TEXT");
    ensureColumn("sales", "place_of_supply", "TEXT");
    ensureColumn("sales", "date_of_supply", "TEXT");
    ensureColumn("sales", "invoice_no", "TEXT");
    ensureColumn("sales", "invoice_sequence", "INTEGER");

    // Backward-compatible migration: product presentation fields.
    ensureColumn("products", "hsn_code", "TEXT");
    ensureColumn("products", "color", "TEXT");

    db.run(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT
  )
`);

    db.get(`SELECT * FROM users WHERE username = 'admin'`, [], (err, row) => {
      if (!row) {
        db.run(`INSERT INTO users (username, password) VALUES (?, ?)`, [
          "admin",
          "admin123",
        ]);
      }
    });

    console.log("Tables initialized");
  });
}

module.exports = initDB;
