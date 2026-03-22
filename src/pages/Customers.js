import { useState, useEffect } from "react";

function Customers() {
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    address: "",
  });

  const fetchCustomers = async () => {
    const data = await window.api.getCustomers();
    setCustomers(data);
  };

  const handleSubmit = async () => {
    if (!form.name) return alert("Name required");

    await window.api.addCustomer(form);
    setForm({ name: "", phone: "", address: "" });
    fetchCustomers();
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Customers</h2>
          <p className="page-sub">Maintain customer records for faster billing and reports.</p>
        </div>
        <span className="badge">Total: {customers.length}</span>
      </div>

      <div className="card">
        <h3>Add Customer</h3>
        <div className="form-grid">
          <input
            className="input"
            placeholder="Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            className="input"
            placeholder="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <input
            className="input"
            placeholder="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <button className="btn" onClick={handleSubmit}>
            Add Customer
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Address</th>
              </tr>
            </thead>

            <tbody>
              {customers.length === 0 ? (
                <tr>
                  <td colSpan="3" className="empty">
                    No customers added yet
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.phone}</td>
                    <td>{c.address}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default Customers;