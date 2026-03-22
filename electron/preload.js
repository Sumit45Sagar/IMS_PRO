const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  login: (data) => ipcRenderer.invoke("login", data),
  addProduct: (product) => ipcRenderer.invoke("add-product", product),
  getProducts: () => ipcRenderer.invoke("get-products"),
  updateStock: (data) => ipcRenderer.invoke("update-stock", data),
  createMultiSale: (items) => ipcRenderer.invoke("create-multi-sale", items),
  getSaleItems: (saleId) => ipcRenderer.invoke("get-sale-items", saleId),
  generateInvoice: (data) => ipcRenderer.invoke("generate-invoice", data),
  getSales: () => ipcRenderer.invoke("get-sales"),
  getDashboard: () => ipcRenderer.invoke("get-dashboard"),
  backupDB: () => ipcRenderer.invoke("backup-db"),
  restoreDB: () => ipcRenderer.invoke("restore-db"),
  addCustomer: (data) => ipcRenderer.invoke("add-customer", data),
  getCustomers: () => ipcRenderer.invoke("get-customers"),
});