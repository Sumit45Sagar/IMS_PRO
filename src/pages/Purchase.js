import { useState, useEffect } from "react";

const ALLOWED_UNITS = ["kg", "g", "ltr", "ml", "pcs", "box", "bag", "mtr"];
const INTEGER_UNITS = ["pcs", "box", "bag"];

const normalizeUnit = (value = "") => value.trim().toLowerCase();

function Purchase() {
  const [materials, setMaterials] = useState([]);
  const [cart, setCart] = useState([]);
  const [rawPurchases, setRawPurchases] = useState([]);
  const [supplier, setSupplier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [editingMaterialId, setEditingMaterialId] = useState(null);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState(null);
  const [selectedPurchaseItems, setSelectedPurchaseItems] = useState([]);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [materialForm, setMaterialForm] = useState({
    name: "",
    category: "",
    unit: "",
    gst_rate: "",
  });

  const [item, setItem] = useState({
    materialId: "",
    quantity: "",
    price: "",
  });

  const fetchMaterials = async () => {
    const data = await window.api.getRawMaterials();
    setMaterials(data);
  };

  const fetchRawPurchases = async () => {
    const data = await window.api.getRawPurchases();
    setRawPurchases(data);
  };

  useEffect(() => {
    fetchMaterials();
    fetchRawPurchases();
  }, []);

  const validateQuantityByUnit = (quantity, unit) => {
    if (quantity <= 0) return false;

    const normalizedUnit = normalizeUnit(unit);

    if (INTEGER_UNITS.includes(normalizedUnit) && !Number.isInteger(quantity)) {
      return false;
    }

    return true;
  };

  const validateMaterialForm = () => {
    if (!materialForm.name.trim()) {
      return "Raw material name is required";
    }

    const unit = normalizeUnit(materialForm.unit);
    if (!unit) return "Unit is required";
    if (!ALLOWED_UNITS.includes(unit)) {
      return `Unit must be one of: ${ALLOWED_UNITS.join(", ")}`;
    }

    if (materialForm.gst_rate !== "") {
      const gst = Number(materialForm.gst_rate);
      if (Number.isNaN(gst) || gst < 0 || gst > 100) {
        return "GST must be between 0 and 100";
      }
    }

    return "";
  };

  const addToCart = () => {
    if (!item.materialId || !item.quantity || !item.price) {
      return alert("Fill all fields");
    }

    const quantity = Number(item.quantity);
    const price = Number(item.price);

    if (!quantity || quantity <= 0 || Number.isNaN(price) || price < 0) {
      return alert("Enter valid quantity and rate");
    }

    const material = materials.find((m) => m.id === parseInt(item.materialId));

    if (!material) return alert("Raw material not found");
    if (!validateQuantityByUnit(quantity, material.unit)) {
      return alert(`Quantity is invalid for unit ${material.unit || "-"}`);
    }

    const existing = cart.find(
      (c) => c.material_id === parseInt(item.materialId),
    );

    if (existing) {
      setCart(
        cart.map((c) =>
          c.material_id === parseInt(item.materialId)
            ? {
                ...c,
                quantity: Number(c.quantity) + quantity,
                price,
              }
            : c,
        ),
      );
    } else {
      setCart([
        ...cart,
        {
          material_id: parseInt(item.materialId),
          quantity,
          price,
          gst_rate: Number(material.gst_rate || 0),
          name: material.name,
          unit: material.unit || "",
        },
      ]);
    }

    setItem({ materialId: "", quantity: "", price: "" });
  };

  const addRawMaterial = async () => {
    const validationError = validateMaterialForm();
    if (validationError) {
      return alert(validationError);
    }

    try {
      const payload = {
        name: materialForm.name.trim(),
        category: materialForm.category.trim(),
        unit: normalizeUnit(materialForm.unit),
        gst_rate: materialForm.gst_rate === "" ? 0 : Number(materialForm.gst_rate),
      };

      if (editingMaterialId) {
        await window.api.updateRawMaterial({
          id: editingMaterialId,
          ...payload,
        });
      } else {
        await window.api.addRawMaterial(payload);
      }

      setEditingMaterialId(null);
      setMaterialForm({ name: "", category: "", unit: "", gst_rate: "" });
      await fetchMaterials();

      if (editingMaterialId) {
        alert("Raw material updated");
      } else {
        alert("Raw material added");
      }
    } catch (err) {
      alert(err);
    }
  };

  const startMaterialEdit = (material) => {
    setEditingMaterialId(material.id);
    setMaterialForm({
      name: material.name || "",
      category: material.category || "",
      unit: material.unit || "",
      gst_rate: material.gst_rate ?? "",
    });
  };

  const cancelMaterialEdit = () => {
    setEditingMaterialId(null);
    setMaterialForm({ name: "", category: "", unit: "", gst_rate: "" });
  };

  const deleteMaterial = async (id) => {
    if (!window.confirm("Delete this raw material?")) return;

    try {
      await window.api.deleteRawMaterial(id);
      if (editingMaterialId === id) {
        cancelMaterialEdit();
      }
      await fetchMaterials();
    } catch (err) {
      alert(err);
    }
  };

  const openPurchaseItems = async (purchaseId) => {
    const items = await window.api.getRawPurchaseItems(purchaseId);
    setSelectedPurchaseId(purchaseId);
    setSelectedPurchaseItems(items);
    setShowPurchaseModal(true);
  };

  const handlePurchaseItemFieldChange = (id, field, value) => {
    setSelectedPurchaseItems(
      selectedPurchaseItems.map((row) =>
        row.id === id ? { ...row, [field]: value } : row,
      ),
    );
  };

  const savePurchaseItemEdit = async (row) => {
    const quantity = Number(row.quantity);
    const price = Number(row.price);
    const gstRate = Number(row.gst_rate || 0);

    if (!validateQuantityByUnit(quantity, row.unit)) {
      return alert(`Quantity is invalid for unit ${row.unit || "-"}`);
    }

    if (Number.isNaN(price) || price < 0) {
      return alert("Rate must be zero or positive");
    }

    if (Number.isNaN(gstRate) || gstRate < 0 || gstRate > 100) {
      return alert("GST must be between 0 and 100");
    }

    try {
      await window.api.updateRawPurchaseItem({
        id: row.id,
        quantity,
        price,
        gst_rate: gstRate,
      });

      const items = await window.api.getRawPurchaseItems(selectedPurchaseId);
      setSelectedPurchaseItems(items);
      await fetchMaterials();
      await fetchRawPurchases();
    } catch (err) {
      alert(err);
    }
  };

  const deleteRawPurchase = async (purchaseId) => {
    if (!window.confirm("Delete this raw purchase entry?")) return;

    try {
      await window.api.deleteRawPurchase(purchaseId);
      if (selectedPurchaseId === purchaseId) {
        setShowPurchaseModal(false);
        setSelectedPurchaseId(null);
        setSelectedPurchaseItems([]);
      }
      await fetchMaterials();
      await fetchRawPurchases();
    } catch (err) {
      alert(err);
    }
  };

  const handlePurchase = async () => {
    if (!supplier || cart.length === 0) {
      return alert("Fill all details");
    }

    try {
      await window.api.createRawPurchase({
        supplier_name: supplier,
        invoice_no: invoiceNo,
        items: cart,
      });

      alert("Raw material purchase added successfully");

      setCart([]);
      setSupplier("");
      setInvoiceNo("");
      await fetchMaterials();
      await fetchRawPurchases();
    } catch (err) {
      alert(err);
    }
  };

  const removeFromCart = (index) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const totalAmount = cart.reduce(
    (sum, c) => sum + Number(c.quantity) * Number(c.price),
    0,
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Raw Material Purchase</h2>
          <p className="page-sub">
            Record vendor purchases for raw materials and increase raw stock.
          </p>
        </div>
        <span className="badge">Items: {cart.length}</span>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>{editingMaterialId ? "Edit Raw Material" : "Add Raw Material"}</h3>
        <div className="form-grid">
          <input
            className="input"
            placeholder="Raw Material Name"
            value={materialForm.name}
            onChange={(e) =>
              setMaterialForm({ ...materialForm, name: e.target.value })
            }
          />
          <input
            className="input"
            placeholder="Category"
            value={materialForm.category}
            onChange={(e) =>
              setMaterialForm({ ...materialForm, category: e.target.value })
            }
          />
          <input
            className="input"
            placeholder="Unit (kg, g, ltr, ml, pcs, box, bag, mtr)"
            value={materialForm.unit}
            onChange={(e) =>
              setMaterialForm({ ...materialForm, unit: e.target.value })
            }
          />
          <input
            className="input"
            placeholder="GST %"
            type="number"
            min="0"
            max="100"
            value={materialForm.gst_rate}
            onChange={(e) =>
              setMaterialForm({ ...materialForm, gst_rate: e.target.value })
            }
          />
          <button className="btn" onClick={addRawMaterial}>
            {editingMaterialId ? "Update Material" : "Add Raw Material"}
          </button>
          {editingMaterialId && (
            <button className="btn btn-secondary" onClick={cancelMaterialEdit}>
              Cancel Edit
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Raw Material Master</h3>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Unit</th>
                <th>GST %</th>
                <th>Stock</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {materials.length === 0 ? (
                <tr>
                  <td colSpan="6" className="empty">
                    No raw materials yet
                  </td>
                </tr>
              ) : (
                materials.map((m) => (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>{m.category || "-"}</td>
                    <td>{m.unit || "-"}</td>
                    <td>{Number(m.gst_rate || 0).toFixed(2)}</td>
                    <td>{Number(m.quantity || 0)}</td>
                    <td>
                      <div className="action-row">
                        <button className="btn" onClick={() => startMaterialEdit(m)}>
                          Edit
                        </button>
                        <button
                          className="btn btn-danger"
                          onClick={() => deleteMaterial(m.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3>Add Purchased Item</h3>
        <div className="form-grid">
          <input
            className="input"
            placeholder="Supplier Name"
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
          />

          <input
            className="input"
            placeholder="Invoice No"
            value={invoiceNo}
            onChange={(e) => setInvoiceNo(e.target.value)}
          />

          <select
            className="input"
            value={item.materialId}
            onChange={(e) => setItem({ ...item, materialId: e.target.value })}
          >
            <option value="">Select Raw Material</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {m.unit ? `(${m.unit})` : ""} - Stock: {Number(m.quantity || 0)}
              </option>
            ))}
          </select>

          <input
            className="input"
            placeholder="Quantity"
            type="number"
            min="0"
            step="0.01"
            value={item.quantity}
            onChange={(e) => setItem({ ...item, quantity: e.target.value })}
          />

          <input
            className="input"
            placeholder="Rate"
            type="number"
            min="0"
            step="0.01"
            value={item.price}
            onChange={(e) => setItem({ ...item, price: e.target.value })}
          />

          <button className="btn" onClick={addToCart}>
            Add Item
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="page-head" style={{ marginBottom: 10 }}>
          <h3>Raw Material Items</h3>
          <span className="badge">Total: ₹{totalAmount.toFixed(2)}</span>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Raw Material</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Total</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {cart.length === 0 ? (
                <tr>
                  <td colSpan="5" className="empty">
                    No items added yet
                  </td>
                </tr>
              ) : (
                cart.map((c, i) => (
                  <tr key={i}>
                    <td>{c.name}</td>
                    <td>
                      {c.quantity} {c.unit || ""}
                    </td>
                    <td>₹{Number(c.price).toFixed(2)}</td>
                    <td>₹{(Number(c.quantity) * Number(c.price)).toFixed(2)}</td>
                    <td>
                      <button
                        className="btn btn-danger"
                        onClick={() => removeFromCart(i)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="action-row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={handlePurchase}>
            Save Raw Purchase
          </button>
          <button className="btn btn-secondary" onClick={() => setCart([])}>
            Clear Items
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Recent Raw Purchase Entries</h3>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Supplier</th>
                <th>Invoice</th>
                <th>Items</th>
                <th>Total</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rawPurchases.length === 0 ? (
                <tr>
                  <td colSpan="7" className="empty">
                    No raw purchase entries yet
                  </td>
                </tr>
              ) : (
                rawPurchases.map((p) => (
                  <tr key={p.id}>
                    <td>RP-{p.id}</td>
                    <td>{p.supplier_name || "-"}</td>
                    <td>{p.invoice_no || "-"}</td>
                    <td>{p.item_count}</td>
                    <td>₹{Number(p.total || 0).toFixed(2)}</td>
                    <td>{new Date(p.date).toLocaleString()}</td>
                    <td>
                      <div className="action-row">
                        <button className="btn" onClick={() => openPurchaseItems(p.id)}>
                          Edit Items
                        </button>
                        <button
                          className="btn btn-danger"
                          onClick={() => deleteRawPurchase(p.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showPurchaseModal && (
        <div className="modal-overlay" onClick={() => setShowPurchaseModal(false)}>
          <div className="card modal-content" onClick={(e) => e.stopPropagation()}>
            <h3>Edit Purchase Items - RP-{selectedPurchaseId}</h3>
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Qty</th>
                    <th>Rate</th>
                    <th>GST %</th>
                    <th>Total</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedPurchaseItems.map((row) => (
                    <tr key={row.id}>
                      <td>
                        {row.name} {row.unit ? `(${row.unit})` : ""}
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.quantity}
                          onChange={(e) =>
                            handlePurchaseItemFieldChange(row.id, "quantity", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.price}
                          onChange={(e) =>
                            handlePurchaseItemFieldChange(row.id, "price", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={row.gst_rate}
                          onChange={(e) =>
                            handlePurchaseItemFieldChange(row.id, "gst_rate", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        ₹
                        {(Number(row.quantity || 0) * Number(row.price || 0)).toFixed(2)}
                      </td>
                      <td>
                        <button className="btn" onClick={() => savePurchaseItemEdit(row)}>
                          Save
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="action-row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => setShowPurchaseModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Purchase;