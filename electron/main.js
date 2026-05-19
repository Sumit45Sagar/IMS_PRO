const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");

const initDB = require("../database/initDB");
const db = require("../database/db");

let mainWindow;

function toSqliteTimestamp(dateValue) {
  return new Date(dateValue).toISOString().slice(0, 19).replace("T", " ");
}

function getFinancialYearInfo(dateValue = new Date()) {
  const date = new Date(dateValue);
  const year = date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  const start = new Date(Date.UTC(year, 3, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year + 1, 3, 1, 0, 0, 0));

  return {
    start: toSqliteTimestamp(start),
    end: toSqliteTimestamp(end),
    label: `FY${String(year).slice(-2)}-${String(year + 1).slice(-2)}`,
  };
}

function getDashboardPeriodInfo(period = "week") {
  const now = new Date();
  const end = new Date(now);
  end.setUTCHours(23, 59, 59, 999);

  const start = new Date(now);
  if (period === "month") {
    start.setUTCDate(start.getUTCDate() - 29);
  } else if (period === "year") {
    start.setUTCDate(start.getUTCDate() - 364);
  } else {
    start.setUTCDate(start.getUTCDate() - 6);
  }
  start.setUTCHours(0, 0, 0, 0);

  return {
    start: toSqliteTimestamp(start),
    end: toSqliteTimestamp(end),
  };
}

function resolveExistingFilePath(candidates) {
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return "";
}

function showMessageBoxWindow(options = {}) {
  const dialogOptions = {
    type: options.type || "info",
    buttons: options.buttons || ["OK"],
    defaultId: 0,
    cancelId: 0,
    message: options.message || "",
    title: options.title || "Shree Krishna Enterprises",
    noLink: true,
  };

  if (mainWindow && !mainWindow.isDestroyed()) {
    dialogOptions.parent = mainWindow;
    dialogOptions.modal = true;
  }

  return dialog.showMessageBoxSync(dialogOptions);
}

ipcMain.on("dialog-alert", (event, message) => {
  showMessageBoxWindow({
    type: "info",
    buttons: ["OK"],
    message: String(message || ""),
  });

  event.returnValue = true;
});

ipcMain.on("dialog-confirm", (event, message) => {
  const buttonIndex = showMessageBoxWindow({
    type: "question",
    buttons: ["OK", "Cancel"],
    message: String(message || ""),
  });

  event.returnValue = buttonIndex === 0;
});

// ===================== IPC HANDLERS ===================== //

// Add Product
ipcMain.handle("add-product", async (event, product) => {
  return new Promise((resolve, reject) => {
    const { name, category, price, quantity, gst_rate, hsn_code, color } = product;

    db.get(
      `SELECT id FROM products WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))`,
      [name],
      (checkErr, existing) => {
        if (checkErr) return reject(checkErr.message);
        if (existing) return reject("Product with same name already exists");

        db.run(
          `INSERT INTO products (name, category, price, quantity, gst_rate, hsn_code, color) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [name, category, price, quantity, gst_rate, hsn_code, color],
          function (err) {
            if (err) reject(err.message);
            else resolve({ id: this.lastID });
          },
        );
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

// Update Product
ipcMain.handle("update-product", async (event, product) => {
  const { id, name, category, price, quantity, gst_rate, hsn_code, color } = product;

  return new Promise((resolve, reject) => {
    db.get(
      `SELECT id FROM products WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id != ?`,
      [name, id],
      (checkErr, existing) => {
        if (checkErr) return reject(checkErr.message);
        if (existing) return reject("Product with same name already exists");

        db.run(
          `UPDATE products
           SET name = ?, category = ?, price = ?, quantity = ?, gst_rate = ?, hsn_code = ?, color = ?
           WHERE id = ?`,
          [name, category, price, quantity, gst_rate, hsn_code, color, id],
          function (err) {
            if (err) return reject(err.message);
            if (this.changes === 0) return reject("Product not found");
            resolve("Product updated");
          },
        );
      },
    );
  });
});

// Delete Product
ipcMain.handle("delete-product", async (event, id) => {
  const productId = Number(id);

  if (!productId) {
    return Promise.reject("Invalid product id");
  }

  return new Promise((resolve, reject) => {
    db.get(
      `SELECT COUNT(*) AS usedCount FROM sale_items WHERE product_id = ?`,
      [productId],
      (saleErr, saleRow) => {
        if (saleErr) return reject(saleErr.message);

        db.get(
          `SELECT COUNT(*) AS usedCount FROM purchase_items WHERE product_id = ?`,
          [productId],
          (purchaseErr, purchaseRow) => {
            if (purchaseErr) return reject(purchaseErr.message);

            db.get(
              `SELECT COUNT(*) AS usedCount FROM transactions WHERE product_id = ?`,
              [productId],
              (txnErr, txnRow) => {
                if (txnErr) return reject(txnErr.message);

                const hasSales = Number(saleRow?.usedCount || 0) > 0;
                const hasPurchases = Number(purchaseRow?.usedCount || 0) > 0;
                const hasTransactions = Number(txnRow?.usedCount || 0) > 0;

                if (hasSales || hasPurchases || hasTransactions) {
                  return reject(
                    "Cannot delete: product has sales, purchase, or stock movement history",
                  );
                }

                db.run(
                  `DELETE FROM products WHERE id = ?`,
                  [productId],
                  function (err) {
                    if (err) return reject(err.message);
                    if (this.changes === 0) return reject("Product not found");
                    resolve("Product deleted");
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
  const {
    items,
    customer_id,
    transport_mode,
    vehicle_no,
    place_of_supply,
    date_of_supply,
  } = data;
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");

      const saleDate = new Date();
      const saleTimestamp = toSqliteTimestamp(saleDate);
      const financialYear = getFinancialYearInfo(saleDate);

      db.get(
        `SELECT COUNT(*) AS count FROM sales WHERE date >= ? AND date < ?`,
        [financialYear.start, financialYear.end],
        (countErr, countRow) => {
          if (countErr) {
            db.run("ROLLBACK");
            return reject(countErr.message);
          }

          const invoiceSequence = Number(countRow?.count || 0) + 1;
          const invoiceNo = `INV-${financialYear.label}-${String(invoiceSequence).padStart(4, "0")}`;

          db.run(
            `INSERT INTO sales (customer_id, transport_mode, vehicle_no, place_of_supply, date_of_supply, invoice_no, invoice_sequence, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)` ,
            [
              customer_id,
              String(transport_mode || "").trim() || null,
              String(vehicle_no || "").trim() || null,
              String(place_of_supply || "").trim() || null,
              String(date_of_supply || "").trim() || null,
              invoiceNo,
              invoiceSequence,
              saleTimestamp,
            ],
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
                  return resolve({ saleId, grandTotal, invoiceNo, invoiceSequence });
                }

                const item = items[i];
                const itemQty = Number(item.quantity);

                if (!Number.isInteger(itemQty) || itemQty <= 0) {
                  db.run("ROLLBACK");
                  return reject("Invalid item quantity");
                }

                db.get(
                  `SELECT price, quantity, COALESCE(gst_rate, 0) AS gst_rate FROM products WHERE id = ?`,
                  [item.product_id],
                  (err, product) => {
                    if (err || !product) {
                      db.run("ROLLBACK");
                      return reject("Product error");
                    }

                    if (product.quantity < itemQty) {
                      db.run("ROLLBACK");
                      return reject("Insufficient stock");
                    }

                    const itemPrice = Number(item.price || product.price);

                    if (!itemPrice || itemPrice <= 0) {
                      db.run("ROLLBACK");
                      return reject("Invalid item price");
                    }

                    const baseTotal = itemPrice * itemQty;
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
                        itemQty,
                        itemPrice,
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
                          [itemQty, item.product_id],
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
        COALESCE(products.hsn_code, '') AS hsn_code,
        COALESCE(products.color, '') AS color,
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
  const {
    items = [],
    total = 0,
    date,
    customer,
    invoiceNo,
    customerName,
    transportMode,
    vehicleNo,
    placeOfSupply,
    dateOfSupply,
  } = data || {};

  const parsedItems = items.map((item) => ({
    ...item,
    base: Number(item?.base || 0),
    cgst: Number(item?.cgst || 0),
    sgst: Number(item?.sgst || 0),
    total: Number(item?.total || 0),
    quantity: Number(item?.quantity || 0),
    price: Number(item?.price || 0),
  }));

  const finalTotal = Math.round(Number(total || 0));
  const totalBeforeTax = parsedItems.reduce((s, i) => s + i.base, 0);
  const totalCGST = parsedItems.reduce((s, i) => s + i.cgst, 0);
  const totalSGST = parsedItems.reduce((s, i) => s + i.sgst, 0);
  const totalIGST = 0;
  const roundOff =
    finalTotal - (totalBeforeTax + totalCGST + totalSGST + totalIGST);

  const customerInfo = customer || {
    name: customerName || "Walk-in",
    address: "",
    gst: "",
    state: "",
    code: "",
  };

  const invoiceDate = date || new Date().toLocaleString();
  const parsedInvoiceDate = new Date(invoiceDate);
  const displayInvoiceDate = Number.isNaN(parsedInvoiceDate.getTime())
    ? String(invoiceDate)
    : parsedInvoiceDate.toLocaleDateString("en-GB");

  const rawSupplyDate = dateOfSupply || invoiceDate;
  const parsedSupplyDate = new Date(rawSupplyDate);
  const displaySupplyDate = Number.isNaN(parsedSupplyDate.getTime())
    ? String(rawSupplyDate)
    : parsedSupplyDate.toLocaleDateString("en-GB");

  const finalInvoiceNo = invoiceNo || `INV-${Date.now()}`;
  const minRows = 10;
  const emptyRowsCount = Math.max(0, minRows - parsedItems.length);
  const itemRowsHTML = parsedItems
    .map(
      (i, index) => `
      <tr>
        <td class="col-sl">${index + 1}</td>
        <td class="col-desc">${i.name || ""}</td>
        <td class="col-hsn">${i.hsn_code || ""}</td>
        <td class="col-color">${i.color || ""}</td>
        <td class="col-qty">${i.quantity || ""}</td>
        <td class="col-rate">${i.price.toFixed(2)}</td>
        <td class="col-amt-rs">${i.base.toFixed(2)}</td>
      </tr>
    `,
    )
    .join("");

  const emptyRowsHTML = Array.from(
    { length: emptyRowsCount },
    () => `
      <tr>
        <td class="col-sl">&nbsp;</td>
        <td class="col-desc">&nbsp;</td>
        <td class="col-hsn">&nbsp;</td>
        <td class="col-color">&nbsp;</td>
        <td class="col-qty">&nbsp;</td>
        <td class="col-rate">&nbsp;</td>
        <td class="col-amt-rs">&nbsp;</td>
      </tr>
    `,
  ).join("");

  function numberToWords(num) {
    const n = Number(num || 0);
    if (!Number.isFinite(n)) return "Rupees Zero";

    const units = [
      "",
      "One",
      "Two",
      "Three",
      "Four",
      "Five",
      "Six",
      "Seven",
      "Eight",
      "Nine",
      "Ten",
      "Eleven",
      "Twelve",
      "Thirteen",
      "Fourteen",
      "Fifteen",
      "Sixteen",
      "Seventeen",
      "Eighteen",
      "Nineteen",
    ];
    const tens = [
      "",
      "",
      "Twenty",
      "Thirty",
      "Forty",
      "Fifty",
      "Sixty",
      "Seventy",
      "Eighty",
      "Ninety",
    ];

    const twoDigitsToWords = (value) => {
      if (value < 20) return units[value];
      const tenPart = Math.floor(value / 10);
      const unitPart = value % 10;
      return `${tens[tenPart]}${unitPart ? ` ${units[unitPart]}` : ""}`;
    };

    const threeDigitsToWords = (value) => {
      const hundredPart = Math.floor(value / 100);
      const rest = value % 100;
      let result = "";
      if (hundredPart) result += `${units[hundredPart]} Hundred`;
      if (rest) {
        result += `${result ? " " : ""}${twoDigitsToWords(rest)}`;
      }
      return result;
    };

    const integerPart = Math.floor(n);
    if (integerPart === 0) return "Rupees Zero";

    const crore = Math.floor(integerPart / 10000000);
    const lakh = Math.floor((integerPart % 10000000) / 100000);
    const thousand = Math.floor((integerPart % 100000) / 1000);
    const hundred = integerPart % 1000;

    const parts = [];
    if (crore) parts.push(`${threeDigitsToWords(crore)} Crore`);
    if (lakh) parts.push(`${threeDigitsToWords(lakh)} Lakh`);
    if (thousand) parts.push(`${threeDigitsToWords(thousand)} Thousand`);
    if (hundred) parts.push(threeDigitsToWords(hundred));

    return `Rupees ${parts.join(" ")}`.trim();
  }

  const cgstRate = totalBeforeTax > 0 ? (totalCGST * 100) / totalBeforeTax : 0;
  const sgstRate = totalBeforeTax > 0 ? (totalSGST * 100) / totalBeforeTax : 0;

  const formatMoney = (value) => Number(value || 0).toFixed(2);

  const logoPath = path.join(__dirname, "../public/logo.jpeg");
  let logoDataUri = "";
  try {
    const logoBuffer = fs.readFileSync(logoPath);
    logoDataUri = `data:image/jpeg;base64,${logoBuffer.toString("base64")}`;
  } catch (logoErr) {
    logoDataUri = "";
  }

  const qrPath = resolveExistingFilePath([
    path.join(__dirname, "../src/components/qr.jpg"),
    path.join(app.getAppPath(), "src/components/qr.jpg"),
    path.join(app.getAppPath(), "build/static/media/qr.jpg"),
  ]);
  let qrDataUri = "";
  try {
    const qrBuffer = fs.readFileSync(qrPath);
    qrDataUri = `data:image/jpeg;base64,${qrBuffer.toString("base64")}`;
  } catch (qrErr) {
    qrDataUri = "";
  }

  const invoiceHTML = `
<html>
<head>
<style>
  @page {
    size: A4;
    margin: 5mm;
  }

  * {
    box-sizing: border-box;
  }

  body {
    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
    margin: 0;
    color: #000;
    font-size: 13px;
    line-height: 1.3;
  }

  .invoice {
    border: 1.5px solid #000;
    max-width: 800px;
    margin: auto;
  }

  /* Header Section */
  .header {
    padding: 10px;
    position: relative;
    text-align: center;
    border-bottom: 1px solid #000;
  }

  .company-logo {
    position: absolute;
    left: 15px;
    top: 10px;
    width: 85px;
    height: 85px;
    border: 1px solid #000;
    border-radius: 50%;
  }

  .header h1 {
    margin: 0;
    font-size: 32px;
    font-weight: 900;
    text-transform: none;
    letter-spacing: 0.5px;
  }

  .header .address {
    margin-top: 5px;
    font-size: 13px;
    font-weight: 600;
    max-width: 80%;
    margin-left: auto;
    margin-right: auto;
  }

  .gst-row {
    margin-top: 8px;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 20px;
  }

  .gst-badge {
    border: 1px solid #000;
    padding: 2px 10px;
    font-weight: 700;
    font-size: 14px;
  }

  .state-code {
    position: absolute;
    right: 15px;
    bottom: 10px;
    font-weight: 700;
  }

  /* Party Info Section */
  .party-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }

  .party-table td {
    border: 1px solid #000;
    padding: 8px;
    vertical-align: top;
    height: 160px; /* Matching the height of the handwritten section */
  }

  .section-title {
    font-weight: 800;
    text-decoration: underline;
    margin-bottom: 8px;
    font-size: 11px;
  }

  .row {
    display: flex;
    align-items: flex-end;
    margin-bottom: 6px;
  }

  .row .key {
    white-space: nowrap;
    font-weight: 600;
    margin-right: 5px;
  }

  .row .line {
    flex: 1;
    border-bottom: 1px dotted #444;
    min-height: 18px;
    padding-left: 5px;
    font-style: italic; /* Mimics handwriting feel */
    color: #00008b; /* Blue ink color */
  }

  /* Items Table */
  .items {
    width: 100%;
    border-collapse: collapse;
  }

  .items th {
    border: 1px solid #000;
    background-color: #f2f2f2;
    font-size: 12px;
    padding: 5px;
    text-align: center;
  }

  .items td {
    border: 1px solid #000;
    padding: 8px 5px;
    height: 35px;
    vertical-align: middle;
  }

  /* Bottom Section Grid */
  .bottom-container,
  .bottom {
    display: flex;
    border-top: 1px solid #000;
  }

  .left-col {
    width: 60%;
    border-right: 1px solid #000;
    display: flex;
    flex-direction: column;
  }

  .right-col {
    width: 40%;
  }

  /* Bank & QR Area */
  .bank-qr-wrapper,
  .bank {
    display: flex;
    min-height: 120px;
    width: 60%;
  }

  .bank-info {
    flex: 1;
    padding: 10px 8px 8px;
    border-right: 1px solid #000;
  }

  .qr {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 145px;
    padding: 6px;
  }

  .qr-box {
    width: 120px;
    height: 120px;
    border: 1px solid #000;
    display: grid;
    place-items: center;
    text-align: center;
    font-size: 11px;
    font-weight: 700;
    overflow: hidden;
  }

  .qr-box img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .totals-wrap {
    border-left: 1px solid #000;
    width: 40%;
  }

  .totals {
    width: 100%;
    border-collapse: collapse;
  }

  .totals td {
    padding: 6px 8px;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.15;
  }

  .totals tr:not(:last-child) td {
    border-bottom: 1px dotted #777;
  }

  .totals .label {
    width: 68%;
  }

  .totals .val {
    width: 32%;
    text-align: right;
  }

  .in-words {
    border-top: 1px solid #000;
    padding: 8px 10px;
    min-height: 34px;
    font-size: 12px;
  }

  .footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    min-height: 64px;
    padding: 10px;
    border-top: 1px solid #000;
    font-size: 12px;
    font-weight: 700;
  }

  .terms {
    border-top: 1px solid #000;
    padding: 6px 10px;
    font-size: 11px;
    font-weight: 700;
  }


  .bank-info .title {
    font-weight: 800;
    text-decoration: underline;
    margin-bottom: 6px;
    font-size: 13px;
  }

  .bank-line {
    display: flex;
    font-size: 11px;
    margin-bottom: 3px;
    line-height: 1.2;
  }

  .bank-line .key { width: 95px; font-weight: 700; }

  .bank-line > div:last-child {
    flex: 1;
  }

  .qr-section {
    width: 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 5px;
  }

  .qr-placeholder {
    width: 90px;
    height: 90px;
    border: 1px solid #000;
  }

  /* Totals Table */
  .totals-table {
    width: 100%;
    border-collapse: collapse;
  }

  .totals-table td {
    border: 1px solid #000;
    padding: 4px 8px;
    font-weight: 700;
  }

  .totals-table td:first-child { width: 65%; }
  .totals-table td:last-child { text-align: right; width: 35%; }

  /* Final Footer Items */
  .words-section {
    padding: 10px;
    border-bottom: 1px solid #000;
    min-height: 50px;
  }

  .signature-section {
    display: flex;
    justify-content: space-between;
    padding: 10px;
    align-items: flex-end;
    min-height: 80px;
  }

  .jurisdiction {
    padding: 5px 10px;
    font-size: 11px;
    font-weight: 700;
  }
</style>
</head>

<body>
<div class="invoice">
  <div class="header">
    ${logoDataUri ? `<img class="company-logo" src="${logoDataUri}" alt="Company Logo" />` : ""}
    <h1>Shree Krishna Enterprises</h1>
    <div class="address">
      Setu Nagar, Behind Asha Hero, New Bypass Road,<br/>
      Anishabad, Patna - 800 002, Mob.: 9431222953, 9386369934
    </div>
    <div class="gst-row">
      <span class="gst-badge">GSTIN : 10DYIPP2324D1ZY</span>
      <span>State Code : 10</span>
    </div>
  </div>

  <table class="party-table">
    <tr>
      <td style="width:50%;">
        <div class="section-title">BILL TO PARTY</div>
        <div class="row"><div class="key">Name:</div><div class="line">${customerInfo?.name || "Walk-in"}</div></div>
        <div class="row"><div class="key">Address:</div><div class="line">${customerInfo?.address || ""}</div></div>
        <div class="row"><div class="key">GSTIN No.:</div><div class="line">${customerInfo?.gst || customerInfo?.gstin || ""}</div></div>
        <div class="row"><div class="key">State:</div><div class="line">${customerInfo?.state || ""}    Code : ${customerInfo?.code || ""}</div></div>
      </td>
      <td style="width:50%;">
        <div class="row"><div class="key">Invoice No.:</div><div class="line">${finalInvoiceNo}</div></div>
        <div class="row"><div class="key">Date:</div><div class="line">${displayInvoiceDate}</div></div>
        <div class="row"><div class="key">Transport Mode:</div><div class="line">${transportMode || ""}</div></div>
        <div class="row"><div class="key">Vehicle No.:</div><div class="line">${vehicleNo || ""}</div></div>
        <div class="row"><div class="key">Date of Supply:</div><div class="line">${displaySupplyDate}</div></div>
        <div class="row"><div class="key">Place of Supply:</div><div class="line">${placeOfSupply || customerInfo?.state || ""}</div></div>
      </td>
    </tr>
  </table>

  <table class="items">
    <tr>
      <th style="width:8%;">Sl.<br/>No.</th>
      <th style="width:56%;">DESCRIPTION</th>
      <th style="width:10%;">HSN</th>
      <th style="width:10%;">Color</th>
      <th style="width:8%;">Qty.</th>
      <th style="width:8%;">Rate</th>
      <th style="width:10%;">Amount<br/>Rs.</th>
    </tr>
    ${itemRowsHTML
      .replace(/col-sl/g, "c")
      .replace(/col-qty/g, "c")
      .replace(/col-rate/g, "r")
      .replace(/col-amt-rs/g, "r")
      .replace(/col-desc/g, "desc")}
    ${emptyRowsHTML
      .replace(/col-sl/g, "c")
      .replace(/col-qty/g, "c")
      .replace(/col-rate/g, "r")
      .replace(/col-amt-rs/g, "r")
      .replace(/col-desc/g, "desc")}
  </table>

  <div class="bottom">
    <div class="bank">
      <div class="bank-info">
        <div class="title">Bank Details :</div>
        <div class="bank-line"><div class="key">Bank Name</div><div>: State Bank of India</div></div>
        <div class="bank-line"><div class="key">Branch</div><div>: Mithapur, Patna</div></div>
        <div class="bank-line"><div class="key">Bank A/C No.</div><div>: 37229194764</div></div>
        <div class="bank-line"><div class="key">IFSC Code</div><div>: SBIN0001511</div></div>
      </div>
      <div class="qr"><div class="qr-box">${qrDataUri ? `<img src="${qrDataUri}" alt="QR Code" />` : `QR / UPI<br/>PAY HERE`}</div></div>
    </div>

    <div class="totals-wrap">
      <table class="totals">
        <tr><td class="label">TOTAL Amt. Before Tax</td><td class="val">${formatMoney(totalBeforeTax)}</td></tr>
        <tr><td class="label">Add IGST @ 0%</td><td class="val">${formatMoney(totalIGST)}</td></tr>
        <tr><td class="label">Add CGST @ ${formatMoney(cgstRate)}%</td><td class="val">${formatMoney(totalCGST)}</td></tr>
        <tr><td class="label">Add SGST @ ${formatMoney(sgstRate)}%</td><td class="val">${formatMoney(totalSGST)}</td></tr>
        <tr><td class="label">Round Off (+/-)</td><td class="val">${formatMoney(roundOff)}</td></tr>
        <tr><td class="label">TOTAL Amt. After Tax</td><td class="val">${formatMoney(finalTotal)}</td></tr>
      </table>
    </div>
  </div>

  <div class="in-words"><strong>Figure in Rupees :</strong> ${numberToWords(finalTotal)} Only</div>

  <div class="footer">
    <div class="for">For Shree Krishna Enterprises</div>
    <div class="sign">Authorised Signatory</div>
  </div>

  <div class="terms">Terms of Sale: All dispute subject to Patna Jurisdiction.</div>
</div>
</body>
</html>
`;

  const win = new BrowserWindow({ show: false });

  try {
    await win.loadURL(
      "data:text/html;charset=utf-8," + encodeURIComponent(invoiceHTML),
    );

    const pdfData = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: "A4",
      landscape: false,
      preferCSSPageSize: true,
    });

    const result = await dialog.showSaveDialog({
      defaultPath: `invoice_${Date.now()}.pdf`,
    });

    if (result.canceled) return "Cancelled";

    fs.writeFileSync(result.filePath, pdfData);

    return result.filePath;
  } finally {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
});

// ===================== REPORTS ===================== //

ipcMain.handle("get-sales", async () => {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT 
        sales.id,
        COALESCE(sales.invoice_no, 'INV-' || sales.id) AS invoice_no,
        sales.date,
        customers.name AS customer_name,
        COALESCE(sales.transport_mode, '') AS transport_mode,
        COALESCE(sales.vehicle_no, '') AS vehicle_no,
        COALESCE(sales.place_of_supply, '') AS place_of_supply,
        COALESCE(sales.date_of_supply, '') AS date_of_supply,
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

ipcMain.handle("get-dashboard", async (event, options = {}) => {
  const period = String(options?.period || "week").toLowerCase();
  const periodRange = getDashboardPeriodInfo(period);

  return new Promise((resolve, reject) => {
    db.serialize(() => {
      let result = {};
      const periodParams = [periodRange.start, periodRange.end];

      // Total Revenue (GST inclusive)
      db.get(
        `
        SELECT 
          SUM(sale_items.total) as baseRevenue,
          SUM(COALESCE(sale_items.gst_amount, sale_items.total * COALESCE(products.gst_rate, 0) / 100.0, 0)) as taxCollected,
          SUM(COALESCE(sale_items.total_with_tax, sale_items.total + (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0), sale_items.total)) as revenue
        FROM sale_items
        JOIN products ON sale_items.product_id = products.id
          JOIN sales ON sale_items.sale_id = sales.id
          WHERE sales.date >= ? AND sales.date < ?
        `,
          periodParams,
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
                  COALESCE(sales.invoice_no, 'INV-' || sales.id) as invoice_no,
                  sales.date,
                  customers.name as customer,
                  SUM(sale_items.total) as base_total,
                  SUM(COALESCE(sale_items.gst_amount, sale_items.total * COALESCE(products.gst_rate, 0) / 100.0, 0)) as gst_total,
                  SUM(COALESCE(sale_items.total_with_tax, sale_items.total + (sale_items.total * COALESCE(products.gst_rate, 0) / 100.0), sale_items.total)) as total
                FROM sales
                LEFT JOIN customers ON sales.customer_id = customers.id
                JOIN sale_items ON sales.id = sale_items.sale_id
                JOIN products ON sale_items.product_id = products.id
                WHERE sales.date >= ? AND sales.date < ?
                GROUP BY sales.id
                ORDER BY sales.id DESC
                LIMIT 5
                `,
                  periodParams,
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
                    JOIN sales ON sale_items.sale_id = sales.id
                    WHERE sales.date >= ? AND sales.date < ?
                    GROUP BY product_id
                    ORDER BY sold DESC
                    LIMIT 5
                    `,
                      periodParams,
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
                        WHERE sales.date >= ? AND sales.date < ?
                        GROUP BY DATE(sales.date)
                        ORDER BY date DESC
                        LIMIT 7
                        `,
                          periodParams,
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
    const { name, phone, address_line1, address_line2, state, code, gstin } =
      customer;

    const address = [address_line1, address_line2, state, code]
      .filter((part) => part && String(part).trim())
      .join(", ");

    db.run(
      `INSERT INTO customers (name, phone, address, address_line1, address_line2, state, code, gstin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, phone, address, address_line1, address_line2, state, code, gstin],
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
  const { name, category, unit } = material;
  const materialName = String(name || "").trim();
  const materialCategory = String(category || "").trim();

  return new Promise((resolve, reject) => {
    if (!materialName) {
      return reject("Raw material name is required");
    }

    db.get(
      `SELECT id FROM raw_materials
       WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))
       AND LOWER(TRIM(COALESCE(category, ''))) = LOWER(TRIM(?))`,
      [materialName, materialCategory],
      (checkErr, existing) => {
        if (checkErr) return reject(checkErr.message);
        if (existing) {
          return reject(
            "Raw material with same name and category already exists",
          );
        }

        db.run(
          `INSERT INTO raw_materials (name, category, unit, gst_rate) VALUES (?, ?, ?, ?)`,
          [materialName, materialCategory || null, unit || null, 0],
          function (err) {
            if (err) return reject(err.message);
            resolve({ id: this.lastID });
          },
        );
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
              (raw_purchase_id, material_id, quantity, price, gst_rate, igst_rate, total)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [
                rawPurchaseId,
                item.material_id,
                item.quantity,
                item.price,
                item.gst_rate || 0,
                item.igst_rate || 0,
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
  const { id, name, category, unit } = data;
  const materialName = String(name || "").trim();
  const materialCategory = String(category || "").trim();

  return new Promise((resolve, reject) => {
    if (!materialName) {
      return reject("Raw material name is required");
    }

    db.get(
      `SELECT id FROM raw_materials
       WHERE LOWER(TRIM(name)) = LOWER(TRIM(?))
       AND LOWER(TRIM(COALESCE(category, ''))) = LOWER(TRIM(?))
       AND id != ?`,
      [materialName, materialCategory, id],
      (checkErr, existing) => {
        if (checkErr) return reject(checkErr.message);
        if (existing) {
          return reject(
            "Raw material with same name and category already exists",
          );
        }

        db.run(
          `UPDATE raw_materials
           SET name = ?, category = ?, unit = ?
           WHERE id = ?`,
          [materialName, materialCategory || null, unit || null, id],
          function (err) {
            if (err) return reject(err.message);
            if (this.changes === 0) return reject("Raw material not found");
            resolve("Raw material updated");
          },
        );
      },
    );
  });
});

ipcMain.handle("update-raw-material-stock", async (event, data) => {
  const materialId = Number(data?.id);
  const stockQuantity = Number(data?.quantity);

  return new Promise((resolve, reject) => {
    if (!materialId || Number.isNaN(stockQuantity) || stockQuantity < 0) {
      return reject("Invalid material stock update request");
    }

    db.run(
      `UPDATE raw_materials SET quantity = ? WHERE id = ?`,
      [stockQuantity, materialId],
      function (err) {
        if (err) return reject(err.message);
        if (this.changes === 0) return reject("Raw material not found");
        resolve("Raw material stock updated");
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
        COALESCE(SUM(rpi.total * (COALESCE(rpi.gst_rate, 0) + COALESCE(rpi.igst_rate, 0)) / 100.0), 0) AS gst_total,
        COALESCE(SUM(rpi.total + (rpi.total * (COALESCE(rpi.gst_rate, 0) + COALESCE(rpi.igst_rate, 0)) / 100.0)), 0) AS total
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
        COALESCE(rpi.igst_rate, 0) AS igst_rate,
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
  const { id, quantity, price, gst_rate, igst_rate } = data;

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
                 SET quantity = ?, price = ?, gst_rate = ?, igst_rate = ?, total = ?
                 WHERE id = ?`,
                [
                  quantity,
                  price,
                  gst_rate || 0,
                  igst_rate || 0,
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
    "Tax Amount (GST+IGST)",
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
  lines.push(`Tax Total (GST+IGST),${Number(summary.gst || 0).toFixed(2)}`);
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
            <th>Tax (GST+IGST)</th>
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
            <td>Tax Total (GST+IGST)</td>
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
    Tax_Amount_GST_IGST: Number(row.gst_total || 0).toFixed(2),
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
    {
      Metric: "Tax Total (GST+IGST)",
      Value: Number(summary.gst || 0).toFixed(2),
    },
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
    icon: path.join(__dirname, "../public/favicon.ico"),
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
}

// ===================== APP ===================== //

app.whenReady().then(() => {
  initDB();
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
