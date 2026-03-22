import { useState, useEffect } from "react";

function Products() {
  const [product, setProduct] = useState({
    name: "",
    category: "",
    price: "",
    quantity: "",
    gst_rate: "",
  });

  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [stockData, setStockData] = useState({
    productId: null,
    type: "",
    quantity: "",
  });

  const handleChange = (e) => {
    setProduct({ ...product, [e.target.name]: e.target.value });
  };

  const fetchProducts = async () => {
    const data = await window.api.getProducts();
    setProducts(data);
  };

  const handleSubmit = async () => {
    if (!product.name || !product.price || !product.quantity) {
      return alert("Fill all fields");
    }

    await window.api.addProduct(product);
    fetchProducts();
  };

  const submitStock = async () => {
    const qty = parseInt(stockData.quantity);

    if (!qty || qty <= 0) return alert("Invalid quantity");

    await window.api.updateStock({
      product_id: stockData.productId,
      type: stockData.type,
      quantity: qty,
    });

    setStockData({ productId: null, type: "", quantity: "" });
    fetchProducts();
  };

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
        <h3>Add Product</h3>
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
          <button className="btn" onClick={handleSubmit}>
            Add Product
          </button>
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
                <th>Price</th>
                <th>Qty</th>
                <th>GST %</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {products
                .filter((p) =>
                  p.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.category || "-"}</td>
                    <td>₹{p.price}</td>
                    <td>{p.quantity}</td>
                    <td>{p.gst_rate || "-"}</td>
                    <td>
                      <div className="action-row">
                        <button
                          className="btn"
                          onClick={() =>
                            setStockData({
                              productId: p.id,
                              type: "IN",
                              quantity: "",
                            })
                          }
                        >
                          + Add
                        </button>

                        <button
                          className="btn btn-secondary"
                          onClick={() =>
                            setStockData({
                              productId: p.id,
                              type: "OUT",
                              quantity: "",
                            })
                          }
                        >
                          - Remove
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
                setStockData({ ...stockData, quantity: e.target.value })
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
