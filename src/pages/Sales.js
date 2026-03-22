import { useState, useEffect } from "react";

function Sales() {
  const [cart, setCart] = useState([]);
  const [products, setProducts] = useState([]);
  const [saleData, setSaleData] = useState({
    productId: "",
    quantity: "",
  });
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState("");

  // Fetch products
  const fetchProducts = async () => {
    const data = await window.api.getProducts();
    setProducts(data);
  };

  // Fetch customers
  const fetchCustomers = async () => {
    const data = await window.api.getCustomers();
    setCustomers(data);
  };

  // Add item to cart
  const addToCart = () => {
    const qty = parseInt(saleData.quantity);

    if (!parseInt(saleData.productId) || !qty || qty <= 0) {
      return alert("Enter valid data");
    }

    const product = products.find((p) => p.id === parseInt(saleData.productId));

    if (!product) return alert("Product not found");

    // 🔴 Check stock availability
    const existing = cart.find(
      (c) => c.product_id === parseInt(saleData.productId),
    );

    const totalQty = existing ? existing.quantity + qty : qty;

    if (totalQty > product.quantity) {
      return alert(`Only ${product.quantity} items available`);
    }

    // ✅ Add or update cart
    if (existing) {
      const updatedCart = cart.map((item) =>
        item.product_id === parseInt(saleData.productId)
          ? { ...item, quantity: item.quantity + qty }
          : item,
      );
      setCart(updatedCart);
    } else {
      setCart([
        ...cart,
        {
          product_id: parseInt(saleData.productId),
          quantity: qty,
        },
      ]);
    }

    setSaleData({ productId: "", quantity: "" });
  };

  //remove item from cart
  const removeFromCart = (productId) => {
    const updatedCart = cart.filter((item) => item.product_id !== productId);

    setCart(updatedCart);
  };

  // Checkout (multi-sale)
  const handleCheckout = async () => {
    if (cart.length === 0) return alert("Cart empty");

    if (!selectedCustomer) {
      return alert("Please select a customer");
    }

    try {
      const res = await window.api.createMultiSale({
        items: cart,
        customer_id: parseInt(selectedCustomer),
      });

      const items = cart.map((c) => {
        const p = products.find((p) => p.id === c.product_id);
        const base = p.price * c.quantity;
        const gstRate = p.gst_rate;

        const gstAmount = base * (gstRate / 100);

        const cgst = gstAmount / 2;
        const sgst = gstAmount / 2;

        const total = base + gstAmount;

        return {
          name: p.name,
          quantity: c.quantity,
          price: p.price,
          gst_rate: gstRate,
          base: base.toFixed(2),
          cgst: cgst.toFixed(2),
          sgst: sgst.toFixed(2),
          total: total.toFixed(2),
        };
      });
      const grandTotal = items.reduce((sum, i) => sum + parseFloat(i.total), 0);

      await window.api.generateInvoice({
        items,
        total: grandTotal,
        date: new Date().toLocaleString(),
        customerName:
          customers.find((c) => c.id === parseInt(selectedCustomer))?.name ||
          "N/A",
      });

      alert(`Sale done! Total: ₹${res.grandTotal}`);

      setCart([]);
      setSelectedCustomer("");
      fetchProducts();
    } catch (err) {
      alert(err);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchCustomers();
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Sales</h2>
          <p className="page-sub">
            Build cart items, attach customer, and complete checkout.
          </p>
        </div>
        <span className="badge">Cart Items: {cart.length}</span>
      </div>

      <div className="card">
        <h3>Add Item to Cart</h3>
        <div className="form-grid">
          <select
            className="input"
            value={saleData.productId}
            onChange={(e) =>
              setSaleData({ ...saleData, productId: e.target.value })
            }
          >
            <option value="">Select Product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Stock: {p.quantity})
              </option>
            ))}
          </select>

          <input
            className="input"
            type="number"
            placeholder="Quantity"
            value={saleData.quantity}
            onChange={(e) =>
              setSaleData({ ...saleData, quantity: e.target.value })
            }
          />

          <select
            className="input"
            value={selectedCustomer}
            onChange={(e) => setSelectedCustomer(e.target.value)}
          >
            <option value="">Select Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button className="btn" onClick={addToCart}>
            Add to Cart
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="page-head" style={{ marginBottom: 10 }}>
          <h3>Cart</h3>
          <span className="badge">
            Grand Total: ₹
            {cart.reduce((sum, item) => {
              const p = products.find((prod) => prod.id === item.product_id);
              return sum + (p?.price || 0) * item.quantity;
            }, 0)}
          </span>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Qty</th>
                <th>Price</th>
                <th>Total</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {cart.length === 0 ? (
                <tr>
                  <td colSpan="5" className="empty">
                    Cart is empty
                  </td>
                </tr>
              ) : (
                cart.map((c, i) => {
                  const p = products.find((prod) => prod.id === c.product_id);

                  return (
                    <tr key={i}>
                      <td>{p?.name}</td>
                      <td>{c.quantity}</td>
                      <td>₹{p?.price}</td>
                      <td>₹{(p?.price || 0) * c.quantity}</td>
                      <td>
                        <button
                          className="btn btn-danger"
                          onClick={() => removeFromCart(c.product_id)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="action-row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={handleCheckout}>
            Checkout
          </button>
          <button className="btn btn-secondary" onClick={() => setCart([])}>
            Clear Cart
          </button>
        </div>
      </div>
    </div>
  );
}

export default Sales;
