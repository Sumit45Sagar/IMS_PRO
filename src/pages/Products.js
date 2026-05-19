import { useState, useEffect } from "react";

function Products() {
  const [product, setProduct] = useState({
    name: "",
    category: "",
    price: "",
    quantity: "",
    gst_rate: "",
    hsn_code: "",
    color: "",
  });

  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [stockData, setStockData] = useState({
    productId: null,
    type: "",
    quantity: "",
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setProduct((prev) => ({ ...prev, [name]: value }));
  };

  const fetchProducts = async () => {
    const data = await window.api.getProducts();
    setProducts(data);
  };

  const handleSubmit = async () => {
    if (!product.name || !product.price || !product.quantity) {
      return alert("Fill all fields");
    }

    const duplicate = products.find(
      (p) => p.name.trim().toLowerCase() === product.name.trim().toLowerCase(),
    );

    if (duplicate) {
      return alert("Product with same name already exists");
    }

    try {
      await window.api.addProduct({
        ...product,
        name: product.name.trim(),
      });
      setProduct({
        name: "",
        category: "",
        price: "",
        quantity: "",
        gst_rate: "",
        hsn_code: "",
        color: "",
      });
      fetchProducts();
    } catch (err) {
      alert(err?.message || String(err) || "Failed to add product");
    }
  };

  const startEdit = (selectedProduct) => {
    setEditingId(selectedProduct.id);
    setProduct({
      name: selectedProduct.name || "",
      category: selectedProduct.category || "",
      price: selectedProduct.price || "",
      quantity: selectedProduct.quantity || "",
      gst_rate: selectedProduct.gst_rate || "",
      hsn_code: selectedProduct.hsn_code || "",
      color: selectedProduct.color || "",
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setProduct({
      name: "",
      category: "",
      price: "",
      quantity: "",
      gst_rate: "",
      hsn_code: "",
      color: "",
    });
  };

  const handleUpdate = async () => {
    if (!product.name || !product.price || !product.quantity) {
      return alert("Fill all fields");
    }

    const duplicate = products.find(
      (p) =>
        p.id !== editingId &&
        p.name.trim().toLowerCase() === product.name.trim().toLowerCase(),
    );

    if (duplicate) {
      return alert("Product with same name already exists");
    }

    try {
      await window.api.updateProduct({
        id: editingId,
        ...product,
        name: product.name.trim(),
      });
      cancelEdit();
      fetchProducts();
    } catch (err) {
      alert(err?.message || String(err) || "Failed to update product");
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete product "${name}"?`)) return;

    try {
      await window.api.deleteProduct(id);
      if (editingId === id) {
        cancelEdit();
      }
      fetchProducts();
    } catch (err) {
      alert(err?.message || String(err) || "Failed to delete product");
    }
  };

  const submitStock = async () => {
    const qty = parseInt(stockData.quantity);

    if (!qty || qty <= 0) return alert("Invalid quantity");

    try {
      await window.api.updateStock({
        product_id: stockData.productId,
        type: stockData.type,
        quantity: qty,
      });

      setStockData({ productId: null, type: "", quantity: "" });
      fetchProducts();
    } catch (err) {
      alert(err?.message || String(err) || "Stock update failed");
    }
  };

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase()),
  );

  const isEditing = editingId !== null;

  useEffect(() => {
    fetchProducts();
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Products</h2>
          <p className="page-sub">
            Create products, track stock, and manage quantities.
          </p>
        </div>
        <span className="badge">Items: {products.length}</span>
      </div>

      <div className="card">
        <h3>{isEditing ? "Edit Product" : "Add Product"}</h3>
        <div className="form-grid">
          <input
            className="input"
            name="name"
            placeholder="Name"
            value={product.name}
            onChange={handleChange}
          />
          <input
            className="input"
            name="category"
            placeholder="Category"
            value={product.category}
            onChange={handleChange}
          />
          <input
            className="input"
            name="price"
            type="number"
            placeholder="Price"
            value={product.price}
            onChange={handleChange}
          />
          <input
            className="input"
            name="quantity"
            type="number"
            placeholder="Quantity"
            value={product.quantity}
            onChange={handleChange}
          />
          <input
            className="input"
            name="gst_rate"
            type="number"
            placeholder="GST % (5 / 12 / 18)"
            value={product.gst_rate}
            onChange={handleChange}
          />
          <input
            className="input"
            name="hsn_code"
            placeholder="HSN Code"
            value={product.hsn_code}
            onChange={handleChange}
          />
          <select
            className="input"
            name="color"
            value={product.color}
            onChange={handleChange}
          >
            <option value="">Select Color</option>
            <option value="blue">Blue</option>
            <option value="pink">Pink</option>
            <option value="lemon">Lemon</option>
          </select>
          {isEditing ? (
            <>
              <button className="btn" onClick={handleUpdate}>
                Update Product
              </button>
              <button className="btn btn-secondary" onClick={cancelEdit}>
                Cancel
              </button>
            </>
          ) : (
            <button className="btn" onClick={handleSubmit}>
              Add Product
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
          <input
            className="input"
            placeholder="Search products by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th className="num-col">Price</th>
                <th className="num-col">Qty</th>
                <th className="num-col">GST %</th>
                <th>HSN Code</th>
                <th>Color</th>
                <th className="actions-col">Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredProducts.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.category || "-"}</td>
                  <td className="num-col">₹{p.price}</td>
                  <td className="num-col">{p.quantity}</td>
                  <td className="num-col">{p.gst_rate || "-"}</td>
                  <td>{p.hsn_code || "-"}</td>
                  <td>{p.color || "-"}</td>
                  <td className="actions-cell">
                    <div className="action-row action-row-compact">
                      <button
                        className="btn btn-icon btn-icon-in"
                        title="Add stock"
                        aria-label="Add stock"
                        onClick={() =>
                          setStockData({
                            productId: p.id,
                            type: "IN",
                            quantity: "",
                          })
                        }
                      >
                        +
                      </button>

                      <button
                        className="btn btn-secondary btn-icon btn-icon-out"
                        title="Remove stock"
                        aria-label="Remove stock"
                        onClick={() =>
                          setStockData({
                            productId: p.id,
                            type: "OUT",
                            quantity: "",
                          })
                        }
                      >
                        -
                      </button>

                      <button
                        className="btn btn-icon btn-icon-edit"
                        title="Edit product"
                        aria-label="Edit product"
                        onClick={() => startEdit(p)}
                      >
                        ✎
                      </button>

                      <button
                        className="btn btn-secondary btn-icon btn-icon-delete"
                        title="Delete product"
                        aria-label="Delete product"
                        onClick={() => handleDelete(p.id, p.name)}
                      >
                        🗑
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {stockData.productId && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>{stockData.type === "IN" ? "Add Stock" : "Remove Stock"}</h3>
          <div className="action-row">
            <input
              className="input"
              type="number"
              placeholder="Quantity"
              value={stockData.quantity}
              onChange={(e) =>
                setStockData((prev) => ({ ...prev, quantity: e.target.value }))
              }
            />
            <button className="btn" onClick={submitStock}>
              Confirm
            </button>
            <button
              className="btn btn-secondary"
              onClick={() =>
                setStockData({ productId: null, type: "", quantity: "" })
              }
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default Products;
