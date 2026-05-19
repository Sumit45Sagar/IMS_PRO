const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  showAlert: (message) => ipcRenderer.sendSync("dialog-alert", message),
  showConfirm: (message) => ipcRenderer.sendSync("dialog-confirm", message),
  login: (data) => ipcRenderer.invoke("login", data),
  addProduct: (product) => ipcRenderer.invoke("add-product", product),
  getProducts: () => ipcRenderer.invoke("get-products"),
  updateProduct: (product) => ipcRenderer.invoke("update-product", product),
  deleteProduct: (id) => ipcRenderer.invoke("delete-product", id),
  updateStock: (data) => ipcRenderer.invoke("update-stock", data),
  createMultiSale: (items) => ipcRenderer.invoke("create-multi-sale", items),
  getSaleItems: (saleId) => ipcRenderer.invoke("get-sale-items", saleId),
  generateInvoice: (data) => ipcRenderer.invoke("generate-invoice", data),
  getSales: () => ipcRenderer.invoke("get-sales"),
  getDashboard: (options) => ipcRenderer.invoke("get-dashboard", options),
  backupDB: () => ipcRenderer.invoke("backup-db"),
  restoreDB: () => ipcRenderer.invoke("restore-db"),
  addCustomer: (data) => ipcRenderer.invoke("add-customer", data),
  getCustomers: () => ipcRenderer.invoke("get-customers"),
  createPurchase: (data) => ipcRenderer.invoke("create-purchase", data),
  addRawMaterial: (data) => ipcRenderer.invoke("add-raw-material", data),
  getRawMaterials: () => ipcRenderer.invoke("get-raw-materials"),
  createRawPurchase: (data) => ipcRenderer.invoke("create-raw-purchase", data),
  updateRawMaterial: (data) => ipcRenderer.invoke("update-raw-material", data),
  updateRawMaterialStock: (data) =>
    ipcRenderer.invoke("update-raw-material-stock", data),
  deleteRawMaterial: (id) => ipcRenderer.invoke("delete-raw-material", id),
  getRawPurchases: () => ipcRenderer.invoke("get-raw-purchases"),
  getRawPurchaseItems: (purchaseId) =>
    ipcRenderer.invoke("get-raw-purchase-items", purchaseId),
  updateRawPurchaseItem: (data) =>
    ipcRenderer.invoke("update-raw-purchase-item", data),
  deleteRawPurchase: (purchaseId) =>
    ipcRenderer.invoke("delete-raw-purchase", purchaseId),
  exportRawPurchasesCsv: (data) =>
    ipcRenderer.invoke("export-raw-purchases-csv", data),
  exportRawPurchasesPdf: (data) =>
    ipcRenderer.invoke("export-raw-purchases-pdf", data),
  exportRawPurchasesXlsx: (data) =>
    ipcRenderer.invoke("export-raw-purchases-xlsx", data),
  exportSalesCsv: (data) => ipcRenderer.invoke("export-sales-csv", data),
  exportSalesPdf: (data) => ipcRenderer.invoke("export-sales-pdf", data),
  exportSalesXlsx: (data) => ipcRenderer.invoke("export-sales-xlsx", data),
});