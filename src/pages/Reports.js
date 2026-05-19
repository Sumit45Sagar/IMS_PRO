import { useState, useEffect } from "react";

function Reports() {
  const [sales, setSales] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [selectedSale, setSelectedSale] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [searchCustomer, setSearchCustomer] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [minAmount, setMinAmount] = useState("");

  const fetchSales = async () => {
    const data = await window.api.getSales();
    setSales(data);
  };

  const handleViewDetails = async (sale) => {
    const items = await window.api.getSaleItems(sale.id);
    setSelectedItems(items);
    setSelectedSale(sale);
    setShowModal(true);
  };

  const exportSalesCsv = async () => {
    if (filteredSales.length === 0) {
      return alert("No filtered sales records to export");
    }

    const result = await window.api.exportSalesCsv({
      rows: filteredSales,
      summary,
      generatedAt: new Date().toLocaleString(),
    });

    if (result !== "Cancelled") {
      alert(`CSV exported:\n${result}`);
    }
  };

  const exportSalesPdf = async () => {
    if (filteredSales.length === 0) {
      return alert("No filtered sales records to export");
    }

    const result = await window.api.exportSalesPdf({
      rows: filteredSales,
      summary,
      generatedAt: new Date().toLocaleString(),
    });

    if (result !== "Cancelled") {
      alert(`PDF exported:\n${result}`);
    }
  };

  const exportSalesXlsx = async () => {
    if (filteredSales.length === 0) {
      return alert("No filtered sales records to export");
    }

    const result = await window.api.exportSalesXlsx({
      rows: filteredSales,
      summary,
      generatedAt: new Date().toLocaleString(),
    });

    if (result !== "Cancelled") {
      alert(`XLSX exported:\n${result}`);
    }
  };


  useEffect(() => {
    fetchSales();
  }, []);

  const filteredSales = sales.filter((s) => {
    const customerName = s.customer_name || "Walk-in";
    const matchCustomer = customerName
      .toLowerCase()
      .includes(searchCustomer.toLowerCase());

    const saleDate = new Date(s.date);

    const matchFrom = fromDate
      ? saleDate >= new Date(fromDate)
      : true;

    const matchTo = toDate
      ? saleDate <= new Date(`${toDate}T23:59:59`)
      : true;

    const matchAmount = minAmount
      ? Number(s.total) >= parseFloat(minAmount)
      : true;

    return matchCustomer && matchFrom && matchTo && matchAmount;
  });

  const summary = filteredSales.reduce(
    (acc, sale) => {
      acc.base += Number(sale.base_total || 0);
      acc.gst += Number(sale.gst_total || 0);
      acc.total += Number(sale.total || 0);
      return acc;
    },
    { base: 0, gst: 0, total: 0 },
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Sales Reports</h2>
          <p className="page-sub">Filter invoice history and inspect sale items quickly.</p>
        </div>
      </div>

      <div className="card">
        <h3>Filters</h3>
        <div className="form-grid">
          <input
            className="input"
            placeholder="Search customer"
            value={searchCustomer}
            onChange={(e) => setSearchCustomer(e.target.value)}
          />

          <input
            type="date"
            className="input"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />

          <input
            type="date"
            className="input"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />

          <input
            className="input"
            placeholder="Min Amount"
            type="number"
            value={minAmount}
            onChange={(e) => setMinAmount(e.target.value)}
          />
        </div>
      </div>

      <div className="kpi-grid" style={{ marginTop: 14 }}>
        <div className="card">
          <p className="kpi-title">Taxable Value</p>
          <h2 className="kpi-value">₹{summary.base.toFixed(2)}</h2>
          <p className="kpi-hint">Filtered sales before GST</p>
        </div>

        <div className="card">
          <p className="kpi-title">GST Total</p>
          <h2 className="kpi-value">₹{summary.gst.toFixed(2)}</h2>
          <p className="kpi-hint">CGST + SGST from filtered sales</p>
        </div>

        <div className="card">
          <p className="kpi-title">Grand Total</p>
          <h2 className="kpi-value">₹{summary.total.toFixed(2)}</h2>
          <p className="kpi-hint">Taxable value + GST</p>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="page-head" style={{ marginBottom: 10 }}>
          <h3>Sales History</h3>
          <div className="action-row">
            <button className="btn" onClick={exportSalesCsv}>
              Export CSV
            </button>
            <button className="btn btn-secondary" onClick={exportSalesPdf}>
              Export PDF
            </button>
            <button className="btn" onClick={exportSalesXlsx}>
              Export XLSX
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice ID</th>
                <th>Base (₹)</th>
                <th>GST (₹)</th>
                <th>Total incl. GST (₹)</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredSales.map((s) => (
                  <tr key={s.id}>
                    <td>{s.invoice_no || `INV-${s.id}`}</td>
                    <td>₹{Number(s.base_total || 0).toFixed(2)}</td>
                    <td>₹{Number(s.gst_total || 0).toFixed(2)}</td>
                    <td>₹{Number(s.total || 0).toFixed(2)}</td>
                    <td>{new Date(s.date).toLocaleString()}</td>
                    <td>{s.customer_name || "Walk-in"}</td>
                    <td>
                      <button className="btn" onClick={() => handleViewDetails(s)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="card modal-content" onClick={(e) => e.stopPropagation()}>
            <h3>Invoice Details</h3>

            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table className="table">
                <tbody>
                  <tr>
                    <th style={{ width: "30%" }}>Transport Mode</th>
                    <td>{selectedSale?.transport_mode || "-"}</td>
                  </tr>
                  <tr>
                    <th>Vehicle Number</th>
                    <td>{selectedSale?.vehicle_no || "-"}</td>
                  </tr>
                  <tr>
                    <th>Place of Supply</th>
                    <td>{selectedSale?.place_of_supply || "-"}</td>
                  </tr>
                  <tr>
                    <th>Date of Supply</th>
                    <td>
                      {selectedSale?.date_of_supply
                        ? new Date(selectedSale.date_of_supply).toLocaleDateString()
                        : "-"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Price</th>
                    <th>GST %</th>
                    <th>CGST</th>
                    <th>SGST</th>
                    <th>Total incl. GST</th>
                  </tr>
                </thead>

                <tbody>
                  {selectedItems.map((item, i) => (
                    <tr key={i}>
                      <td>{item.name}</td>
                      <td>{item.quantity}</td>
                      <td>₹{item.price}</td>
                      <td>{item.gst_rate}%</td>
                      <td>₹{Number(item.cgst || 0).toFixed(2)}</td>
                      <td>₹{Number(item.sgst || 0).toFixed(2)}</td>
                      <td>₹{Number(item.total || 0).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="action-row" style={{ marginTop: 12 }}>
              <button
                className="btn"
                onClick={() => {
                  setShowModal(false);
                  setSelectedSale(null);
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Reports;
