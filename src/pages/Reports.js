import { useState, useEffect } from "react";

function Reports() {
  const [sales, setSales] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [searchCustomer, setSearchCustomer] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [minAmount, setMinAmount] = useState("");

  const fetchSales = async () => {
    const data = await window.api.getSales();
    setSales(data);
  };

  const handleViewDetails = async (saleId) => {
    const items = await window.api.getSaleItems(saleId);
    setSelectedItems(items);
    setShowModal(true);
  };

  useEffect(() => {
    fetchSales();
  }, []);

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

      <div className="card" style={{ marginTop: 14 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice ID</th>
                <th>Total (₹)</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {sales
                .filter((s) => {
                  const matchCustomer = s.customer_name
                    ?.toLowerCase()
                    .includes(searchCustomer.toLowerCase());

                  const saleDate = new Date(s.date);

                  const matchFrom = fromDate
                    ? saleDate >= new Date(fromDate)
                    : true;

                  const matchTo = toDate
                    ? saleDate <= new Date(`${toDate}T23:59:59`)
                    : true;

                  const matchAmount = minAmount
                    ? s.total >= parseFloat(minAmount)
                    : true;

                  return matchCustomer && matchFrom && matchTo && matchAmount;
                })
                .map((s) => (
                  <tr key={s.id}>
                    <td>INV-{s.id}</td>
                    <td>₹{s.total}</td>
                    <td>{new Date(s.date).toLocaleString()}</td>
                    <td>{s.customer_name}</td>
                    <td>
                      <button className="btn" onClick={() => handleViewDetails(s.id)}>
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

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Price</th>
                    <th>Total</th>
                  </tr>
                </thead>

                <tbody>
                  {selectedItems.map((item, i) => (
                    <tr key={i}>
                      <td>{item.name}</td>
                      <td>{item.quantity}</td>
                      <td>₹{item.price}</td>
                      <td>₹{item.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="action-row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => setShowModal(false)}>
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
