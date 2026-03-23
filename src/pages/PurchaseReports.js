import { useState, useEffect } from "react";

function PurchaseReports() {
  const [rawMaterials, setRawMaterials] = useState([]);
  const [rawPurchases, setRawPurchases] = useState([]);
  const [selectedRawItems, setSelectedRawItems] = useState([]);
  const [showRawModal, setShowRawModal] = useState(false);
  const [rawSupplier, setRawSupplier] = useState("");
  const [rawFromDate, setRawFromDate] = useState("");
  const [rawToDate, setRawToDate] = useState("");
  const [rawMinAmount, setRawMinAmount] = useState("");

  const fetchRawReports = async () => {
    const [materials, purchases] = await Promise.all([
      window.api.getRawMaterials(),
      window.api.getRawPurchases(),
    ]);

    setRawMaterials(materials);
    setRawPurchases(purchases);
  };

  const handleViewRawDetails = async (purchaseId) => {
    const items = await window.api.getRawPurchaseItems(purchaseId);
    setSelectedRawItems(items);
    setShowRawModal(true);
  };

  const filteredRawPurchases = rawPurchases.filter((p) => {
    const supplierName = p.supplier_name || "";
    const matchSupplier = supplierName
      .toLowerCase()
      .includes(rawSupplier.toLowerCase());

    const purchaseDate = new Date(p.date);

    const matchFrom = rawFromDate ? purchaseDate >= new Date(rawFromDate) : true;
    const matchTo = rawToDate
      ? purchaseDate <= new Date(`${rawToDate}T23:59:59`)
      : true;

    const matchAmount = rawMinAmount
      ? Number(p.total || 0) >= parseFloat(rawMinAmount)
      : true;

    return matchSupplier && matchFrom && matchTo && matchAmount;
  });

  const rawSummary = filteredRawPurchases.reduce(
    (acc, p) => {
      acc.base += Number(p.base_total || 0);
      acc.gst += Number(p.gst_total || 0);
      acc.total += Number(p.total || 0);
      return acc;
    },
    { base: 0, gst: 0, total: 0 },
  );

  const exportRawCsv = async () => {
    if (filteredRawPurchases.length === 0) {
      return alert("No filtered raw purchase records to export");
    }

    const result = await window.api.exportRawPurchasesCsv({
      rows: filteredRawPurchases,
      summary: rawSummary,
      generatedAt: new Date().toLocaleString(),
    });

    if (result !== "Cancelled") {
      alert(`CSV exported:\n${result}`);
    }
  };

  const exportRawPdf = async () => {
    if (filteredRawPurchases.length === 0) {
      return alert("No filtered raw purchase records to export");
    }

    const result = await window.api.exportRawPurchasesPdf({
      rows: filteredRawPurchases,
      summary: rawSummary,
      generatedAt: new Date().toLocaleString(),
    });

    if (result !== "Cancelled") {
      alert(`PDF exported:\n${result}`);
    }
  };

  const exportRawXlsx = async () => {
    if (filteredRawPurchases.length === 0) {
      return alert("No filtered raw purchase records to export");
    }

    const result = await window.api.exportRawPurchasesXlsx({
      rows: filteredRawPurchases,
      summary: rawSummary,
      generatedAt: new Date().toLocaleString(),
    });

    if (result !== "Cancelled") {
      alert(`XLSX exported:\n${result}`);
    }
  };

  useEffect(() => {
    fetchRawReports();
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Purchase Reports</h2>
          <p className="page-sub">
            Track raw stock ledger and analyze supplier-wise purchase history.
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 10 }}>
        <div className="card">
          <h3>Raw Stock Ledger</h3>
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Material</th>
                  <th>Category</th>
                  <th>Unit</th>
                  <th>Current Stock</th>
                  <th>GST %</th>
                </tr>
              </thead>
              <tbody>
                {rawMaterials.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty">
                      No raw materials found
                    </td>
                  </tr>
                ) : (
                  rawMaterials.map((m) => (
                    <tr key={m.id}>
                      <td>{m.name}</td>
                      <td>{m.category || "-"}</td>
                      <td>{m.unit || "-"}</td>
                      <td>{Number(m.quantity || 0)}</td>
                      <td>{Number(m.gst_rate || 0).toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3>Purchase Filters</h3>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <input
              className="input"
              placeholder="Search supplier"
              value={rawSupplier}
              onChange={(e) => setRawSupplier(e.target.value)}
            />
            <input
              type="date"
              className="input"
              value={rawFromDate}
              onChange={(e) => setRawFromDate(e.target.value)}
            />
            <input
              type="date"
              className="input"
              value={rawToDate}
              onChange={(e) => setRawToDate(e.target.value)}
            />
            <input
              className="input"
              placeholder="Min Amount"
              type="number"
              value={rawMinAmount}
              onChange={(e) => setRawMinAmount(e.target.value)}
            />
          </div>

          <div className="kpi-grid" style={{ marginTop: 14 }}>
            <div className="card">
              <p className="kpi-title">Base Value</p>
              <h2 className="kpi-value">₹{rawSummary.base.toFixed(2)}</h2>
              <p className="kpi-hint">Taxable purchase value</p>
            </div>

            <div className="card">
              <p className="kpi-title">GST Value</p>
              <h2 className="kpi-value">₹{rawSummary.gst.toFixed(2)}</h2>
              <p className="kpi-hint">Input tax on filtered purchases</p>
            </div>

            <div className="card">
              <p className="kpi-title">Grand Total</p>
              <h2 className="kpi-value">₹{rawSummary.total.toFixed(2)}</h2>
              <p className="kpi-hint">Base + GST</p>
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="page-head" style={{ marginBottom: 10 }}>
          <h3>Purchase History</h3>
          <div className="action-row">
            <button className="btn" onClick={exportRawCsv}>
              Export CSV
            </button>
            <button className="btn btn-secondary" onClick={exportRawPdf}>
              Export PDF
            </button>
            <button className="btn" onClick={exportRawXlsx}>
              Export XLSX
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Purchase ID</th>
                <th>Supplier</th>
                <th>Invoice</th>
                <th>Items</th>
                <th>Base (₹)</th>
                <th>GST (₹)</th>
                <th>Total (₹)</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRawPurchases.length === 0 ? (
                <tr>
                  <td colSpan="9" className="empty">
                    No raw purchases found
                  </td>
                </tr>
              ) : (
                filteredRawPurchases.map((p) => (
                  <tr key={p.id}>
                    <td>RP-{p.id}</td>
                    <td>{p.supplier_name || "-"}</td>
                    <td>{p.invoice_no || "-"}</td>
                    <td>{p.item_count}</td>
                    <td>₹{Number(p.base_total || 0).toFixed(2)}</td>
                    <td>₹{Number(p.gst_total || 0).toFixed(2)}</td>
                    <td>₹{Number(p.total || 0).toFixed(2)}</td>
                    <td>{new Date(p.date).toLocaleString()}</td>
                    <td>
                      <button className="btn" onClick={() => handleViewRawDetails(p.id)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showRawModal && (
        <div className="modal-overlay" onClick={() => setShowRawModal(false)}>
          <div className="card modal-content" onClick={(e) => e.stopPropagation()}>
            <h3>Purchase Details</h3>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Qty</th>
                    <th>Rate</th>
                    <th>GST %</th>
                    <th>Base</th>
                    <th>Total incl. GST</th>
                  </tr>
                </thead>

                <tbody>
                  {selectedRawItems.map((item, i) => {
                    const base = Number(item.total || 0);
                    const total = base + base * (Number(item.gst_rate || 0) / 100);

                    return (
                      <tr key={i}>
                        <td>
                          {item.name} {item.unit ? `(${item.unit})` : ""}
                        </td>
                        <td>{item.quantity}</td>
                        <td>₹{Number(item.price || 0).toFixed(2)}</td>
                        <td>{Number(item.gst_rate || 0).toFixed(2)}%</td>
                        <td>₹{base.toFixed(2)}</td>
                        <td>₹{total.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="action-row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => setShowRawModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PurchaseReports;
