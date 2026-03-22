const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("fs");
const path = require("path");

const initDB = require("../database/initDB");
const db = require("../database/db");

let mainWindow;

// ===================== IPC HANDLERS ===================== //

// Add Product
ipcMain.handle("add-product", async (event, product) => {
  return new Promise((resolve, reject) => {
    const { name, category, price, quantity, gst_rate } = product;

    db.run(
      `INSERT INTO products (name, category, price, quantity, gst_rate) VALUES (?, ?, ?, ?, ?)`,
      [name, category, price, quantity, gst_rate],
      function (err) {
        if (err) reject(err.message);
        else resolve({ id: this.lastID });
      },
    );
  });
});

// Get Products
ipcMain.handle("get-products", async () => {
  return new Promise((resolve, reject) => {
    db.all(`SELECT * FROM products ORDER BY id DESC`, [], (err, rows) => {
      if (err) reject(err.message);
      else resolve(rows);
    });
  });
});

// Update Stock
ipcMain.handle("update-stock", async (event, data) => {
  const { product_id, type, quantity } = data;

  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");

      db.get(
        `SELECT quantity FROM products WHERE id = ?`,
        [product_id],
        (err, row) => {
          if (err || !row) {
            db.run("ROLLBACK");
            return reject("Product error");
          }

          if (type === "OUT" && row.quantity < quantity) {
            db.run("ROLLBACK");
            return reject("Not enough stock available");
          }

          db.run(
            `INSERT INTO transactions (product_id, type, quantity) VALUES (?, ?, ?)`,
            [product_id, type, quantity],
          );

          const op = type === "IN" ? "+" : "-";

          db.run(
            `UPDATE products SET quantity = quantity ${op} ? WHERE id = ?`,
            [quantity, product_id],
            function (err) {
              if (err) {
                db.run("ROLLBACK");
                reject(err.message);
              } else {
                db.run("COMMIT");
                resolve("Stock updated");
              }
            },
          );
        },
      );
    });
  });
});

// ===================== MULTI SALE ===================== //

ipcMain.handle("create-multi-sale", async (event, data) => {
  const { items, customer_id } = data;
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");

      db.run(
        `INSERT INTO sales (customer_id) VALUES (?)`,
        [customer_id],
        function (err) {
          if (err) {
            db.run("ROLLBACK");
            return reject(err.message);
          }

          const saleId = this.lastID;
          let grandTotal = 0;

          const processItem = (i) => {
            if (i >= items.length) {
              db.run("COMMIT");
              return resolve({ saleId, grandTotal });
            }

            const item = items[i];

            db.get(
              `SELECT price, quantity FROM products WHERE id = ?`,
              [item.product_id],
              (err, product) => {
                if (err || !product) {
                  db.run("ROLLBACK");
                  return reject("Product error");
                }

                if (product.quantity < item.quantity) {
                  db.run("ROLLBACK");
                  return reject("Insufficient stock");
                }

                const total = product.price * item.quantity;
                grandTotal += total;

                db.run(
                  `INSERT INTO sale_items (sale_id, product_id, quantity, price, total)
                 VALUES (?, ?, ?, ?, ?)`,
                  [
                    saleId,
                    item.product_id,
                    item.quantity,
                    product.price,
                    total,
                  ],
                  (err) => {
                    if (err) {
                      db.run("ROLLBACK");
                      return reject(err.message);
                    }

                    db.run(
                      `UPDATE products SET quantity = quantity - ? WHERE id = ?`,
                      [item.quantity, item.product_id],
                      (err) => {
                        if (err) {
                          db.run("ROLLBACK");
                          return reject(err.message);
                        }

                        processItem(i + 1);
                      },
                    );
                  },
                );
              },
            );
          };

          processItem(0);
        },
      );
    });
  });
});

ipcMain.handle("get-sale-items", async (event, saleId) => {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT 
        products.name,
        sale_items.quantity,
        sale_items.price,
        sale_items.total
      FROM sale_items
      JOIN products ON sale_items.product_id = products.id
      WHERE sale_items.sale_id = ?
      `,
      [saleId],
      (err, rows) => {
        if (err) reject(err.message);
        else resolve(rows);
      },
    );
  });
});

// ===================== INVOICE ===================== //

ipcMain.handle("generate-invoice", async (event, data) => {
  const { items, total, date, customerName } = data;

  const invoiceHTML = `
<html>
<head>
<style>
  body {
    font-family: Arial;
    padding: 30px;
  }

  h1, h2, h3 {
    text-align: center;
  }

  .header {
    text-align: center;
    margin-bottom: 20px;
  }

  .box {
    border: 2px solid #8b5e3c;
    padding: 20px;
  }

  .details {
    margin-top: 10px;
    text-align: center;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 20px;
  }

  th, td {
    border: 1px solid black;
    padding: 10px;
    text-align: center;
  }

  .footer {
    margin-top: 40px;
    display: flex;
    justify-content: space-between;
  }
</style>
</head>

<body>

<div class="box">

  <h2>SALES INVOICE</h2>
  <p style="text-align:center;">Date: ${date}</p>
  <p>Invoice No: INV-${Date.now()}</p>
  <div class="header">
    <h2>SHREE KRISHNA ENTERPRISES</h2>
    <p>
      Setu Nagar, Behind Asha Hero New Bypass Road,<br/>
      Anishabad Patna - 800002
    </p>
    <p><strong>GSTIN: 10DYIPP2324DY1ZY</strong></p>
  </div>

  <div class="details">
    <p><strong>Customer:</strong> ${customerName || "Walk-in"}</p>
  </div>

  <h3>Itemized Details</h3>

  <table>
    <tr>
      <th>Item Name</th>
      <th>Qty</th>
      <th>Price</th>
      <th>Base</th>
      <th>CGST</th>
      <th>SGST</th>
      <th>Total</th>
    </tr>

    ${items
      .map(
        (i) => `
      <tr>
        <td>${i.name}</td>
        <td>${i.quantity}</td>
        <td>₹${i.price}</td>
        <td>₹${i.base}</td>
        <td>₹${i.cgst}</td>
        <td>₹${i.sgst}</td>
        <td>₹${i.total}</td>
      </tr>
    `,
      )
      .join("")}

  </table>

  <h3>Tax Summary</h3>
  <p>Total CGST: ₹${items.reduce((s,i)=>s+parseFloat(i.cgst),0).toFixed(2)}</p>
  <p>Total SGST: ₹${items.reduce((s,i)=>s+parseFloat(i.sgst),0).toFixed(2)}</p>
  <p><strong>Grand Total: ₹${total}</strong></p>

  <h3 style="text-align:right;">Grand Total: ₹${total}</h3>

  <div class="footer">
    <div>
      <p><strong>Mobile:</strong> 9431222953, 9386369934</p>
      <p><strong>Email:</strong> abhaypandey.mts@gmail.com</p>
    </div>

    <div>
      <p><strong>Proprietor</strong></p>
    </div>
  </div>

</div>

</body>
</html>
`;

  const win = new BrowserWindow({ show: false });

  await win.loadURL(
    "data:text/html;charset=utf-8," + encodeURIComponent(invoiceHTML),
  );

  const pdfData = await win.webContents.printToPDF({});

  const result = await dialog.showSaveDialog({
    defaultPath: `invoice_${Date.now()}.pdf`,
  });

  if (result.canceled) return "Cancelled";

  fs.writeFileSync(result.filePath, pdfData);

  win.close(); // ✅ Fix memory leak

  return result.filePath;
});

// ===================== REPORTS ===================== //

ipcMain.handle("get-sales", async () => {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT 
        sales.id,
        sales.date,
        customers.name AS customer_name,
        SUM(sale_items.total) as total
      FROM sales
      JOIN sale_items ON sales.id = sale_items.sale_id
      LEFT JOIN customers ON sales.customer_id = customers.id
      GROUP BY sales.id
      ORDER BY sales.id DESC
      `,
      [],
      (err, rows) => {
        if (err) reject(err.message);
        else resolve(rows);
      },
    );
  });
});

// ===================== DASHBOARD ===================== //

ipcMain.handle("get-dashboard", async () => {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      let result = {};

      // Total Revenue
      db.get(`SELECT SUM(total) as revenue FROM sale_items`, [], (err, row) => {
        if (err) return reject(err.message);
        result.revenue = row.revenue || 0;

        // Total Products
        db.get(`SELECT COUNT(*) as count FROM products`, [], (err, row) => {
          if (err) return reject(err.message);
          result.totalProducts = row.count;

          // Low Stock
          db.all(
            `SELECT * FROM products WHERE quantity <= 5`,
            [],
            (err, rows) => {
              if (err) return reject(err.message);
              result.lowStock = rows;

              // Recent Sales
              db.all(
                `
                SELECT 
                  sales.id,
                  sales.date,
                  customers.name as customer,
                  SUM(sale_items.total) as total
                FROM sales
                LEFT JOIN customers ON sales.customer_id = customers.id
                JOIN sale_items ON sales.id = sale_items.sale_id
                GROUP BY sales.id
                ORDER BY sales.id DESC
                LIMIT 5
                `,
                [],
                (err, rows) => {
                  if (err) return reject(err.message);
                  result.recentSales = rows;

                  // Top Products
                  db.all(
                    `
                    SELECT 
                      products.name,
                      SUM(sale_items.quantity) as sold
                    FROM sale_items
                    JOIN products ON sale_items.product_id = products.id
                    GROUP BY product_id
                    ORDER BY sold DESC
                    LIMIT 5
                    `,
                    [],
                    (err, rows) => {
                      if (err) return reject(err.message);
                      result.topProducts = rows;

                      // Sales Trend (Last 7 Days)
                      db.all(
                        `
                        SELECT 
                          DATE(sales.date) as date,
                          SUM(sale_items.total) as total
                        FROM sales
                        JOIN sale_items ON sales.id = sale_items.sale_id
                        GROUP BY DATE(sales.date)
                        ORDER BY date DESC
                        LIMIT 7
                        `,
                        [],
                        (err, rows) => {
                          if (err) return reject(err.message);

                          result.salesTrend = rows.reverse(); // chronological
                          resolve(result);
                        },
                      );
                    },
                  );
                },
              );
            },
          );
        });
      });
    });
  });
});

// ===================== BACKUP ===================== //

ipcMain.handle("backup-db", async () => {
  const dbPath = db.filename;

  const result = await dialog.showSaveDialog({
    defaultPath: `backup_${Date.now()}.db`,
  });

  if (result.canceled) return "Cancelled";

  fs.copyFileSync(dbPath, result.filePath);
  return result.filePath;
});

// ===================== RESTORE ===================== //

ipcMain.handle("restore-db", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openFile"],
  });

  if (result.canceled) return "Cancelled";

  const backupPath = result.filePaths[0];
  const dbPath = db.filename;

  return new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) return reject(err.message);

      try {
        fs.copyFileSync(backupPath, dbPath);
        resolve("Restored. Restart app.");
      } catch (err) {
        reject(err.message);
      }
    });
  });
});

// ===================== LOGIN ===================== //

ipcMain.handle("login", async (event, data) => {
  const { username, password } = data;

  return new Promise((resolve, reject) => {
    db.get(
      `SELECT * FROM users WHERE username = ? AND password = ?`,
      [username, password],
      (err, row) => {
        if (err) reject(err.message);
        else resolve({ success: !!row });
      },
    );
  });
});

//add customer
ipcMain.handle("add-customer", async (event, customer) => {
  return new Promise((resolve, reject) => {
    const { name, phone, address } = customer;

    db.run(
      `INSERT INTO customers (name, phone, address) VALUES (?, ?, ?)`,
      [name, phone, address],
      function (err) {
        if (err) reject(err.message);
        else resolve({ id: this.lastID });
      },
    );
  });
});

//get customers
ipcMain.handle("get-customers", async () => {
  return new Promise((resolve, reject) => {
    db.all(`SELECT * FROM customers ORDER BY id DESC`, [], (err, rows) => {
      if (err) reject(err.message);
      else resolve(rows);
    });
  });
});

// ===================== WINDOW ===================== //

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
    },
  });

  mainWindow.loadURL("http://localhost:3000");
}

// ===================== APP ===================== //

app.whenReady().then(() => {
  initDB();
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
