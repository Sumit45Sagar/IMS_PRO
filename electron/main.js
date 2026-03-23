const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");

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
              `SELECT price, quantity, COALESCE(gst_rate, 0) AS gst_rate FROM products WHERE id = ?`,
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

                const baseTotal = product.price * item.quantity;
                const gstAmount = baseTotal * (product.gst_rate / 100);
                const cgst = gstAmount / 2;
                const sgst = gstAmount / 2;
                const totalWithTax = baseTotal + gstAmount;
                grandTotal += totalWithTax;

                db.run(
                  `INSERT INTO sale_items (sale_id, product_id, quantity, price, total, gst_rate, gst_amount, cgst, sgst, total_with_tax)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                  [
                    saleId,
                    item.product_id,
                    item.quantity,
                    product.price,
                    baseTotal,
                    product.gst_rate,
                    gstAmount,
                    cgst,
                    sgst,
                    totalWithTax,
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
        sale_items.total as base_total,
        COALESCE(sale_items.gst_rate, products.gst_rate, 0) as gst_rate,
        COALESCE(sale_items.gst_amount, (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0), 0) as gst_amount,
        COALESCE(sale_items.cgst, (sale_items.total * COALESCE(products.gst_rate, 0) / 200.0), 0) as cgst,
        COALESCE(sale_items.sgst, (sale_items.total * COALESCE(products.gst_rate, 0) / 200.0), 0) as sgst,
        COALESCE(sale_items.total_with_tax, (sale_items.total + (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0)), sale_items.total) as total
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
  <p>Total CGST: ₹${items.reduce((s, i) => s + parseFloat(i.cgst), 0).toFixed(2)}</p>
  <p>Total SGST: ₹${items.reduce((s, i) => s + parseFloat(i.sgst), 0).toFixed(2)}</p>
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
        SUM(sale_items.total) as base_total,
        SUM(COALESCE(sale_items.gst_amount, sale_items.total * COALESCE(products.gst_rate, 0) / 100.0, 0)) as gst_total,
        SUM(COALESCE(sale_items.total_with_tax, sale_items.total + (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0), sale_items.total)) as total
      FROM sales
      JOIN sale_items ON sales.id = sale_items.sale_id
      JOIN products ON sale_items.product_id = products.id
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

      // Total Revenue (GST inclusive)
      db.get(
        `
        SELECT 
          SUM(sale_items.total) as baseRevenue,
          SUM(COALESCE(sale_items.gst_amount, sale_items.total * COALESCE(products.gst_rate, 0) / 100.0, 0)) as taxCollected,
          SUM(COALESCE(sale_items.total_with_tax, sale_items.total + (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0), sale_items.total)) as revenue
        FROM sale_items
        JOIN products ON sale_items.product_id = products.id
        `,
        [],
        (err, row) => {
          if (err) return reject(err.message);
          result.baseRevenue = row.baseRevenue || 0;
          result.revenue = row.revenue || 0;
          result.taxCollected = row.taxCollected || 0;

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
                  SUM(sale_items.total) as base_total,
                  SUM(COALESCE(sale_items.gst_amount, sale_items.total * COALESCE(products.gst_rate, 0) / 100.0, 0)) as gst_total,
                  SUM(COALESCE(sale_items.total_with_tax, sale_items.total + (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0), sale_items.total)) as total
                FROM sales
                LEFT JOIN customers ON sales.customer_id = customers.id
                JOIN sale_items ON sales.id = sale_items.sale_id
                JOIN products ON sale_items.product_id = products.id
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
                          SUM(sale_items.total) as base_total,
                          SUM(COALESCE(sale_items.gst_amount, sale_items.total * COALESCE(products.gst_rate, 0) / 100.0, 0)) as gst_total,
                          SUM(COALESCE(sale_items.total_with_tax, sale_items.total + (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0), sale_items.total)) as total
                        FROM sales
                        JOIN sale_items ON sales.id = sale_items.sale_id
                        JOIN products ON sale_items.product_id = products.id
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
        },
      );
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

//create purchase
ipcMain.handle("create-purchase", async (event, data) => {
  const { supplier_name, invoice_no, items } = data;

  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");

      // Insert purchase
      db.run(
        `INSERT INTO purchases (supplier_name, invoice_no) VALUES (?, ?)`,
        [supplier_name, invoice_no],
        function (err) {
          if (err) {
            db.run("ROLLBACK");
            return reject(err.message);
          }

          const purchaseId = this.lastID;

          const processItem = (i) => {
            if (i >= items.length) {
              db.run("COMMIT");
              return resolve("Purchase added");
            }

            const item = items[i];

            const total = item.price * item.quantity;

            // Insert item
            db.run(
              `INSERT INTO purchase_items 
               (purchase_id, product_id, quantity, price, gst_rate, total)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                purchaseId,
                item.product_id,
                item.quantity,
                item.price,
                item.gst_rate,
                total,
              ],
              (err) => {
                if (err) {
                  db.run("ROLLBACK");
                  return reject(err.message);
                }

                // 🔥 Increase stock
                db.run(
                  `UPDATE products SET quantity = quantity + ? WHERE id = ?`,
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
          };

          processItem(0);
        },
      );
    });
  });
});

ipcMain.handle("add-raw-material", async (event, material) => {
  const { name, category, unit, gst_rate } = material;

  return new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO raw_materials (name, category, unit, gst_rate) VALUES (?, ?, ?, ?)`,
      [name, category || null, unit || null, gst_rate || 0],
      function (err) {
        if (err) return reject(err.message);
        resolve({ id: this.lastID });
      },
    );
  });
});

ipcMain.handle("get-raw-materials", async () => {
  return new Promise((resolve, reject) => {
    db.all(`SELECT * FROM raw_materials ORDER BY id DESC`, [], (err, rows) => {
      if (err) return reject(err.message);
      resolve(rows);
    });
  });
});

ipcMain.handle("create-raw-purchase", async (event, data) => {
  const { supplier_name, invoice_no, items } = data;

  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");

      db.run(
        `INSERT INTO raw_purchases (supplier_name, invoice_no) VALUES (?, ?)`,
        [supplier_name, invoice_no],
        function (err) {
          if (err) {
            db.run("ROLLBACK");
            return reject(err.message);
          }

          const rawPurchaseId = this.lastID;

          const processItem = (i) => {
            if (i >= items.length) {
              db.run("COMMIT");
              return resolve({ rawPurchaseId });
            }

            const item = items[i];
            const total = Number(item.price) * Number(item.quantity);

            db.run(
              `INSERT INTO raw_purchase_items
              (raw_purchase_id, material_id, quantity, price, gst_rate, total)
              VALUES (?, ?, ?, ?, ?, ?)`,
              [
                rawPurchaseId,
                item.material_id,
                item.quantity,
                item.price,
                item.gst_rate || 0,
                total,
              ],
              (insertErr) => {
                if (insertErr) {
                  db.run("ROLLBACK");
                  return reject(insertErr.message);
                }

                db.run(
                  `UPDATE raw_materials SET quantity = quantity + ? WHERE id = ?`,
                  [item.quantity, item.material_id],
                  (updateErr) => {
                    if (updateErr) {
                      db.run("ROLLBACK");
                      return reject(updateErr.message);
                    }

                    processItem(i + 1);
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

ipcMain.handle("update-raw-material", async (event, data) => {
  const { id, name, category, unit, gst_rate } = data;

  return new Promise((resolve, reject) => {
    db.run(
      `UPDATE raw_materials
       SET name = ?, category = ?, unit = ?, gst_rate = ?
       WHERE id = ?`,
      [name, category || null, unit || null, gst_rate || 0, id],
      function (err) {
        if (err) return reject(err.message);
        if (this.changes === 0) return reject("Raw material not found");
        resolve("Raw material updated");
      },
    );
  });
});

ipcMain.handle("delete-raw-material", async (event, id) => {
  return new Promise((resolve, reject) => {
    db.get(
      `SELECT COUNT(*) AS usedCount FROM raw_purchase_items WHERE material_id = ?`,
      [id],
      (countErr, row) => {
        if (countErr) return reject(countErr.message);
        if (row.usedCount > 0) {
          return reject("Cannot delete: material has purchase history");
        }

        db.run(`DELETE FROM raw_materials WHERE id = ?`, [id], function (err) {
          if (err) return reject(err.message);
          if (this.changes === 0) return reject("Raw material not found");
          resolve("Raw material deleted");
        });
      },
    );
  });
});

ipcMain.handle("get-raw-purchases", async () => {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT
        rp.id,
        rp.supplier_name,
        rp.invoice_no,
        rp.date,
        COUNT(rpi.id) AS item_count,
        COALESCE(SUM(rpi.total), 0) AS base_total,
        COALESCE(SUM(rpi.total * COALESCE(rpi.gst_rate, 0) / 100.0), 0) AS gst_total,
        COALESCE(SUM(rpi.total + (rpi.total * COALESCE(rpi.gst_rate, 0) / 100.0)), 0) AS total
      FROM raw_purchases rp
      LEFT JOIN raw_purchase_items rpi ON rp.id = rpi.raw_purchase_id
      GROUP BY rp.id
      ORDER BY rp.id DESC
      `,
      [],
      (err, rows) => {
        if (err) return reject(err.message);
        resolve(rows);
      },
    );
  });
});

ipcMain.handle("get-raw-purchase-items", async (event, purchaseId) => {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT
        rpi.id,
        rpi.raw_purchase_id,
        rpi.material_id,
        rpi.quantity,
        rpi.price,
        rpi.gst_rate,
        rpi.total,
        rm.name,
        rm.unit
      FROM raw_purchase_items rpi
      JOIN raw_materials rm ON rm.id = rpi.material_id
      WHERE rpi.raw_purchase_id = ?
      ORDER BY rpi.id ASC
      `,
      [purchaseId],
      (err, rows) => {
        if (err) return reject(err.message);
        resolve(rows);
      },
    );
  });
});

ipcMain.handle("update-raw-purchase-item", async (event, data) => {
  const { id, quantity, price, gst_rate } = data;

  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");

      db.get(
        `SELECT material_id, quantity FROM raw_purchase_items WHERE id = ?`,
        [id],
        (findErr, row) => {
          if (findErr || !row) {
            db.run("ROLLBACK");
            return reject(
              findErr ? findErr.message : "Purchase item not found",
            );
          }

          const deltaQty = Number(quantity) - Number(row.quantity);

          db.get(
            `SELECT quantity FROM raw_materials WHERE id = ?`,
            [row.material_id],
            (stockErr, material) => {
              if (stockErr || !material) {
                db.run("ROLLBACK");
                return reject(
                  stockErr ? stockErr.message : "Raw material not found",
                );
              }

              if (Number(material.quantity) + deltaQty < 0) {
                db.run("ROLLBACK");
                return reject("Update would make stock negative");
              }

              db.run(
                `UPDATE raw_purchase_items
                 SET quantity = ?, price = ?, gst_rate = ?, total = ?
                 WHERE id = ?`,
                [
                  quantity,
                  price,
                  gst_rate || 0,
                  Number(quantity) * Number(price),
                  id,
                ],
                (updateErr) => {
                  if (updateErr) {
                    db.run("ROLLBACK");
                    return reject(updateErr.message);
                  }

                  db.run(
                    `UPDATE raw_materials SET quantity = quantity + ? WHERE id = ?`,
                    [deltaQty, row.material_id],
                    (stockUpdateErr) => {
                      if (stockUpdateErr) {
                        db.run("ROLLBACK");
                        return reject(stockUpdateErr.message);
                      }

                      db.run("COMMIT");
                      resolve("Purchase item updated");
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

ipcMain.handle("delete-raw-purchase", async (event, purchaseId) => {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");

      db.all(
        `SELECT material_id, quantity FROM raw_purchase_items WHERE raw_purchase_id = ?`,
        [purchaseId],
        (itemsErr, items) => {
          if (itemsErr) {
            db.run("ROLLBACK");
            return reject(itemsErr.message);
          }

          const rollbackStock = (i) => {
            if (i >= items.length) {
              db.run(
                `DELETE FROM raw_purchase_items WHERE raw_purchase_id = ?`,
                [purchaseId],
                (delItemsErr) => {
                  if (delItemsErr) {
                    db.run("ROLLBACK");
                    return reject(delItemsErr.message);
                  }

                  db.run(
                    `DELETE FROM raw_purchases WHERE id = ?`,
                    [purchaseId],
                    function (delPurchaseErr) {
                      if (delPurchaseErr) {
                        db.run("ROLLBACK");
                        return reject(delPurchaseErr.message);
                      }

                      if (this.changes === 0) {
                        db.run("ROLLBACK");
                        return reject("Raw purchase not found");
                      }

                      db.run("COMMIT");
                      resolve("Raw purchase deleted");
                    },
                  );
                },
              );
              return;
            }

            const item = items[i];

            db.get(
              `SELECT quantity FROM raw_materials WHERE id = ?`,
              [item.material_id],
              (stockErr, material) => {
                if (stockErr || !material) {
                  db.run("ROLLBACK");
                  return reject(
                    stockErr ? stockErr.message : "Raw material not found",
                  );
                }

                if (Number(material.quantity) < Number(item.quantity)) {
                  db.run("ROLLBACK");
                  return reject(
                    "Cannot delete purchase: stock would become negative",
                  );
                }

                db.run(
                  `UPDATE raw_materials SET quantity = quantity - ? WHERE id = ?`,
                  [item.quantity, item.material_id],
                  (updateErr) => {
                    if (updateErr) {
                      db.run("ROLLBACK");
                      return reject(updateErr.message);
                    }

                    rollbackStock(i + 1);
                  },
                );
              },
            );
          };

          rollbackStock(0);
        },
      );
    });
  });
});

ipcMain.handle("export-raw-purchases-csv", async (event, payload) => {
  const { rows = [], summary = {}, generatedAt } = payload || {};

  const escapeCsv = (value) => {
    const stringValue = String(value ?? "");
    if (/[",\n]/.test(stringValue)) {
      return `"${stringValue.replace(/"/g, '""')}"`;
    }
    return stringValue;
  };

  const header = [
    "Purchase ID",
    "Supplier",
    "Invoice",
    "Items",
    "Base Amount",
    "GST Amount",
    "Total Amount",
    "Date",
  ];

  const lines = [header.join(",")];

  rows.forEach((row) => {
    const csvRow = [
      `RP-${row.id}`,
      row.supplier_name || "-",
      row.invoice_no || "-",
      row.item_count || 0,
      Number(row.base_total || 0).toFixed(2),
      Number(row.gst_total || 0).toFixed(2),
      Number(row.total || 0).toFixed(2),
      new Date(row.date).toLocaleString(),
    ].map(escapeCsv);

    lines.push(csvRow.join(","));
  });

  lines.push("");
  lines.push(
    `Generated At,${escapeCsv(generatedAt || new Date().toLocaleString())}`,
  );
  lines.push(`Filtered Count,${rows.length}`);
  lines.push(`Base Total,${Number(summary.base || 0).toFixed(2)}`);
  lines.push(`GST Total,${Number(summary.gst || 0).toFixed(2)}`);
  lines.push(`Grand Total,${Number(summary.total || 0).toFixed(2)}`);

  const csvContent = lines.join("\n");

  const result = await dialog.showSaveDialog({
    defaultPath: `raw_purchase_report_${Date.now()}.csv`,
  });

  if (result.canceled) return "Cancelled";

  fs.writeFileSync(result.filePath, csvContent, "utf8");
  return result.filePath;
});

ipcMain.handle("export-raw-purchases-pdf", async (event, payload) => {
  const { rows = [], summary = {}, generatedAt } = payload || {};

  const formatMoney = (value) => Number(value || 0).toFixed(2);

  const reportHTML = `
  <html>
    <head>
      <style>
        body {
          font-family: Arial, sans-serif;
          padding: 24px;
          color: #121212;
        }
        h2 {
          margin: 0;
        }
        .meta {
          margin: 8px 0 16px;
          color: #444;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 10px;
          font-size: 12px;
        }
        th, td {
          border: 1px solid #d4d4d4;
          padding: 8px;
          text-align: left;
        }
        th {
          background: #f3f3f3;
        }
        .summary {
          margin-top: 16px;
          width: 300px;
        }
        .summary td:first-child {
          font-weight: bold;
        }
      </style>
    </head>
    <body>
      <h2>Raw Purchase Report</h2>
      <p class="meta">Generated At: ${generatedAt || new Date().toLocaleString()}</p>

      <table>
        <thead>
          <tr>
            <th>Purchase ID</th>
            <th>Supplier</th>
            <th>Invoice</th>
            <th>Items</th>
            <th>Base</th>
            <th>GST</th>
            <th>Total</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (row) => `
            <tr>
              <td>RP-${row.id}</td>
              <td>${row.supplier_name || "-"}</td>
              <td>${row.invoice_no || "-"}</td>
              <td>${row.item_count || 0}</td>
              <td>₹${formatMoney(row.base_total)}</td>
              <td>₹${formatMoney(row.gst_total)}</td>
              <td>₹${formatMoney(row.total)}</td>
              <td>${new Date(row.date).toLocaleString()}</td>
            </tr>
          `,
            )
            .join("")}
        </tbody>
      </table>

      <table class="summary">
        <tbody>
          <tr>
            <td>Filtered Entries</td>
            <td>${rows.length}</td>
          </tr>
          <tr>
            <td>Base Total</td>
            <td>₹${formatMoney(summary.base)}</td>
          </tr>
          <tr>
            <td>GST Total</td>
            <td>₹${formatMoney(summary.gst)}</td>
          </tr>
          <tr>
            <td>Grand Total</td>
            <td>₹${formatMoney(summary.total)}</td>
          </tr>
        </tbody>
      </table>
    </body>
  </html>
  `;

  const win = new BrowserWindow({ show: false });
  await win.loadURL(
    "data:text/html;charset=utf-8," + encodeURIComponent(reportHTML),
  );

  const pdfData = await win.webContents.printToPDF({});

  const result = await dialog.showSaveDialog({
    defaultPath: `raw_purchase_report_${Date.now()}.pdf`,
  });

  if (result.canceled) {
    win.close();
    return "Cancelled";
  }

  fs.writeFileSync(result.filePath, pdfData);
  win.close();

  return result.filePath;
});

ipcMain.handle("export-raw-purchases-xlsx", async (event, payload) => {
  const { rows = [], summary = {}, generatedAt } = payload || {};

  const workbook = XLSX.utils.book_new();

  const purchasesSheetRows = rows.map((row) => ({
    Purchase_ID: `RP-${row.id}`,
    Supplier: row.supplier_name || "-",
    Invoice: row.invoice_no || "-",
    Items: row.item_count || 0,
    Base_Amount: Number(row.base_total || 0).toFixed(2),
    GST_Amount: Number(row.gst_total || 0).toFixed(2),
    Total_Amount: Number(row.total || 0).toFixed(2),
    Date: new Date(row.date).toLocaleString(),
  }));

  const summarySheetRows = [
    {
      Metric: "Generated At",
      Value: generatedAt || new Date().toLocaleString(),
    },
    { Metric: "Filtered Entries", Value: rows.length },
    { Metric: "Base Total", Value: Number(summary.base || 0).toFixed(2) },
    { Metric: "GST Total", Value: Number(summary.gst || 0).toFixed(2) },
    { Metric: "Grand Total", Value: Number(summary.total || 0).toFixed(2) },
  ];

  const purchasesSheet = XLSX.utils.json_to_sheet(purchasesSheetRows);
  const summarySheet = XLSX.utils.json_to_sheet(summarySheetRows);

  XLSX.utils.book_append_sheet(workbook, purchasesSheet, "Raw Purchases");
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

  const result = await dialog.showSaveDialog({
    defaultPath: `raw_purchase_report_${Date.now()}.xlsx`,
  });

  if (result.canceled) return "Cancelled";

  XLSX.writeFile(workbook, result.filePath);
  return result.filePath;
});

ipcMain.handle("export-sales-csv", async (event, payload) => {
  const { rows = [], summary = {}, generatedAt } = payload || {};

  const escapeCsv = (value) => {
    const stringValue = String(value ?? "");
    if (/[",\n]/.test(stringValue)) {
      return `"${stringValue.replace(/"/g, '""')}"`;
    }
    return stringValue;
  };

  const header = [
    "Invoice ID",
    "Customer",
    "Base Amount",
    "GST Amount",
    "Total Amount",
    "Date",
  ];

  const lines = [header.join(",")];

  rows.forEach((row) => {
    const csvRow = [
      `INV-${row.id}`,
      row.customer_name || "Walk-in",
      Number(row.base_total || 0).toFixed(2),
      Number(row.gst_total || 0).toFixed(2),
      Number(row.total || 0).toFixed(2),
      new Date(row.date).toLocaleString(),
    ].map(escapeCsv);

    lines.push(csvRow.join(","));
  });

  lines.push("");
  lines.push(
    `Generated At,${escapeCsv(generatedAt || new Date().toLocaleString())}`,
  );
  lines.push(`Filtered Count,${rows.length}`);
  lines.push(`Base Total,${Number(summary.base || 0).toFixed(2)}`);
  lines.push(`GST Total,${Number(summary.gst || 0).toFixed(2)}`);
  lines.push(`Grand Total,${Number(summary.total || 0).toFixed(2)}`);

  const csvContent = lines.join("\n");

  const result = await dialog.showSaveDialog({
    defaultPath: `sales_report_${Date.now()}.csv`,
  });

  if (result.canceled) return "Cancelled";

  fs.writeFileSync(result.filePath, csvContent, "utf8");
  return result.filePath;
});

ipcMain.handle("export-sales-pdf", async (event, payload) => {
  const { rows = [], summary = {}, generatedAt } = payload || {};

  const formatMoney = (value) => Number(value || 0).toFixed(2);

  const reportHTML = `
  <html>
    <head>
      <style>
        body {
          font-family: Arial, sans-serif;
          padding: 24px;
          color: #121212;
        }
        h2 {
          margin: 0;
        }
        .meta {
          margin: 8px 0 16px;
          color: #444;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 10px;
          font-size: 12px;
        }
        th, td {
          border: 1px solid #d4d4d4;
          padding: 8px;
          text-align: left;
        }
        th {
          background: #f3f3f3;
        }
        .summary {
          margin-top: 16px;
          width: 300px;
        }
        .summary td:first-child {
          font-weight: bold;
        }
      </style>
    </head>
    <body>
      <h2>Sales Report</h2>
      <p class="meta">Generated At: ${generatedAt || new Date().toLocaleString()}</p>

      <table>
        <thead>
          <tr>
            <th>Invoice ID</th>
            <th>Customer</th>
            <th>Base</th>
            <th>GST</th>
            <th>Total</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (row) => `
            <tr>
              <td>INV-${row.id}</td>
              <td>${row.customer_name || "Walk-in"}</td>
              <td>₹${formatMoney(row.base_total)}</td>
              <td>₹${formatMoney(row.gst_total)}</td>
              <td>₹${formatMoney(row.total)}</td>
              <td>${new Date(row.date).toLocaleString()}</td>
            </tr>
          `,
            )
            .join("")}
        </tbody>
      </table>

      <table class="summary">
        <tbody>
          <tr>
            <td>Filtered Entries</td>
            <td>${rows.length}</td>
          </tr>
          <tr>
            <td>Base Total</td>
            <td>₹${formatMoney(summary.base)}</td>
          </tr>
          <tr>
            <td>GST Total</td>
            <td>₹${formatMoney(summary.gst)}</td>
          </tr>
          <tr>
            <td>Grand Total</td>
            <td>₹${formatMoney(summary.total)}</td>
          </tr>
        </tbody>
      </table>
    </body>
  </html>
  `;

  const win = new BrowserWindow({ show: false });
  await win.loadURL(
    "data:text/html;charset=utf-8," + encodeURIComponent(reportHTML),
  );

  const pdfData = await win.webContents.printToPDF({});

  const result = await dialog.showSaveDialog({
    defaultPath: `sales_report_${Date.now()}.pdf`,
  });

  if (result.canceled) {
    win.close();
    return "Cancelled";
  }

  fs.writeFileSync(result.filePath, pdfData);
  win.close();

  return result.filePath;
});

ipcMain.handle("export-sales-xlsx", async (event, payload) => {
  const { rows = [], summary = {}, generatedAt } = payload || {};

  const workbook = XLSX.utils.book_new();

  const salesSheetRows = rows.map((row) => ({
    Invoice_ID: `INV-${row.id}`,
    Customer: row.customer_name || "Walk-in",
    Base_Amount: Number(row.base_total || 0).toFixed(2),
    GST_Amount: Number(row.gst_total || 0).toFixed(2),
    Total_Amount: Number(row.total || 0).toFixed(2),
    Date: new Date(row.date).toLocaleString(),
  }));

  const summarySheetRows = [
    {
      Metric: "Generated At",
      Value: generatedAt || new Date().toLocaleString(),
    },
    { Metric: "Filtered Entries", Value: rows.length },
    { Metric: "Base Total", Value: Number(summary.base || 0).toFixed(2) },
    { Metric: "GST Total", Value: Number(summary.gst || 0).toFixed(2) },
    { Metric: "Grand Total", Value: Number(summary.total || 0).toFixed(2) },
  ];

  const salesSheet = XLSX.utils.json_to_sheet(salesSheetRows);
  const summarySheet = XLSX.utils.json_to_sheet(summarySheetRows);

  XLSX.utils.book_append_sheet(workbook, salesSheet, "Sales");
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

  const result = await dialog.showSaveDialog({
    defaultPath: `sales_report_${Date.now()}.xlsx`,
  });

  if (result.canceled) return "Cancelled";

  XLSX.writeFile(workbook, result.filePath);
  return result.filePath;
});

// ===================== WINDOW ===================== //

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1300,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
    },
  });

  // mainWindow.loadURL("http://localhost:3000");
  const isDev = !app.isPackaged;

  if (isDev) {
    mainWindow.loadURL("http://localhost:3000");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../build/index.html"));
  }
  mainWindow.webContents.openDevTools();

  // 🔥 LOG LOAD ERRORS
  mainWindow.webContents.on("did-fail-load", (e, code, desc) => {
    console.error("Load failed:", desc);
  });
}

// ===================== APP ===================== //

app.whenReady().then(() => {
  initDB();
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
