import { useState, useEffect } from "react";

function Customers() {
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    address_line1: "",
    state: "",
    code: "",
    gstin: "",
  });

  const fetchCustomers = async () => {
    const data = await window.api.getCustomers();
    setCustomers(data);
  };

  const handleSubmit = async () => {
    if (!form.name) return alert("Name required");

    await window.api.addCustomer(form);
    setForm({
      name: "",
      phone: "",
      address_line1: "",
      state: "",
      code: "",
      gstin: "",
    });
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
            onChange={(e) =>
              setForm((prev) => ({ ...prev, name: e.target.value }))
            }
          />
          <input
            className="input"
            placeholder="Phone"
            value={form.phone}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, phone: e.target.value }))
            }
          />
          <input
            className="input"
            placeholder="Address"
            value={form.address_line1}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, address_line1: e.target.value }))
            }
          />
          <input
            className="input"
            placeholder="State"
            value={form.state}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, state: e.target.value }))
            }
          />
          <input
            className="input"
            placeholder="Code"
            value={form.code}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, code: e.target.value }))
            }
          />
          <input
            className="input"
            placeholder="GSTIN"
            value={form.gstin}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, gstin: e.target.value }))
            }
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
                <th>State</th>
                <th>Code</th>
                <th>GSTIN</th>
              </tr>
            </thead>

            <tbody>
              {customers.length === 0 ? (
                <tr>
                  <td colSpan="6" className="empty">
                    No customers added yet
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.phone}</td>
                    <td>{c.address_line1 || c.address || "-"}</td>
                    <td>{c.state || "-"}</td>
                    <td>{c.code || "-"}</td>
                    <td>{c.gstin || "-"}</td>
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