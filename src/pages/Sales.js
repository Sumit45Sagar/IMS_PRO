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
  const [transportDetails, setTransportDetails] = useState({
    transportMode: "",
    vehicleNo: "",
    placeOfSupply: "",
    dateOfSupply: new Date().toISOString().slice(0, 10),
  });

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
      setCart((prev) =>
        prev.map((item) =>
          item.product_id === parseInt(saleData.productId)
            ? {
                ...item,
                quantity: item.quantity + qty,
                price: Number(item.price || product.price),
              }
            : item,
        ),
      );
    } else {
      setCart((prev) => [
        ...prev,
        {
          product_id: parseInt(saleData.productId),
          quantity: qty,
          price: Number(product.price),
        },
      ]);
    }

    setSaleData({ productId: "", quantity: "" });
  };

  //remove item from cart
  const removeFromCart = (productId) => {
    setCart((prev) => prev.filter((item) => item.product_id !== productId));
  };

  // Update cart item quantity or price from table edits
  const updateCartItem = (productId, field, value) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    setCart((prev) =>
      prev.map((item) => {
        if (item.product_id !== productId) return item;

        if (field === "quantity") {
          const qty = parseInt(value, 10);
          if (!qty || qty <= 0) return item;
          if (qty > product.quantity) {
            alert(`Only ${product.quantity} items available`);
            return item;
          }
          return { ...item, quantity: qty };
        }

        if (field === "price") {
          const price = parseFloat(value);
          if (Number.isNaN(price) || price <= 0) return item;
          return { ...item, price };
        }

        return item;
      }),
    );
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
        transport_mode: transportDetails.transportMode,
        vehicle_no: transportDetails.vehicleNo,
        place_of_supply: transportDetails.placeOfSupply,
        date_of_supply: transportDetails.dateOfSupply,
      });

      const savedItems = await window.api.getSaleItems(res.saleId);

      const items = savedItems.map((item) => ({
        name: item.name,
        hsn_code: item.hsn_code || "",
        color: item.color || "",
        quantity: Number(item.quantity || 0),
        price: Number(item.price || 0),
        gst_rate: Number(item.gst_rate || 0),
        base: Number(item.base_total || 0).toFixed(2),
        cgst: Number(item.cgst || 0).toFixed(2),
        sgst: Number(item.sgst || 0).toFixed(2),
        total: Number(item.total || 0).toFixed(2),
      }));

      const grandTotal = items.reduce((sum, i) => sum + Number(i.total || 0), 0);
      const selectedCustomerInfo = customers.find(
        (c) => c.id === parseInt(selectedCustomer),
      );

      await window.api.generateInvoice({
        items,
        total: grandTotal,
        date: new Date().toLocaleString(),
        invoiceNo: res.invoiceNo || `INV-${res.saleId}`,
        customer: {
          name: selectedCustomerInfo?.name || "Walk-in",
          address: selectedCustomerInfo?.address || "",
          gst: selectedCustomerInfo?.gstin || "",
          state: selectedCustomerInfo?.state || "",
          code: selectedCustomerInfo?.code || "",
        },
        customerName: selectedCustomerInfo?.name || "Walk-in",
        transportMode: transportDetails.transportMode,
        vehicleNo: transportDetails.vehicleNo,
        placeOfSupply:
          transportDetails.placeOfSupply || selectedCustomerInfo?.state || "",
        dateOfSupply: transportDetails.dateOfSupply,
      });

      alert(`Sale done! Total: ₹${Number(grandTotal).toFixed(2)}`);

      setCart([]);
      setSelectedCustomer("");
      setTransportDetails({
        transportMode: "",
        vehicleNo: "",
        placeOfSupply: "",
        dateOfSupply: new Date().toISOString().slice(0, 10),
      });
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
              setSaleData((prev) => ({ ...prev, productId: e.target.value }))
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
              setSaleData((prev) => ({ ...prev, quantity: e.target.value }))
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
        <h3>Transport Details</h3>
        <div className="form-grid">
          <input
            className="input"
            placeholder="Transport Mode"
            value={transportDetails.transportMode}
            onChange={(e) =>
              setTransportDetails((prev) => ({
                ...prev,
                transportMode: e.target.value,
              }))
            }
          />

          <input
            className="input"
            placeholder="Vehicle Number"
            value={transportDetails.vehicleNo}
            onChange={(e) =>
              setTransportDetails((prev) => ({
                ...prev,
                vehicleNo: e.target.value,
              }))
            }
          />

          <input
            className="input"
            placeholder="Place of Supply"
            value={transportDetails.placeOfSupply}
            onChange={(e) =>
              setTransportDetails((prev) => ({
                ...prev,
                placeOfSupply: e.target.value,
              }))
            }
          />

          <input
            type="date"
            className="input"
            value={transportDetails.dateOfSupply}
            onChange={(e) =>
              setTransportDetails((prev) => ({
                ...prev,
                dateOfSupply: e.target.value,
              }))
            }
          />
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="page-head" style={{ marginBottom: 10 }}>
          <h3>Cart</h3>
          <span className="badge">
            Grand Total: ₹
            {cart.reduce((sum, item) => {
              const p = products.find((prod) => prod.id === item.product_id);
              const itemPrice = Number(item.price || p?.price || 0);
              return sum + itemPrice * item.quantity;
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
                  const itemPrice = Number(c.price || p?.price || 0);

                  return (
                    <tr key={i}>
                      <td>{p?.name}</td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min="1"
                          value={c.quantity}
                          onChange={(e) =>
                            updateCartItem(
                              c.product_id,
                              "quantity",
                              e.target.value,
                            )
                          }
                          style={{ width: 90 }}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={itemPrice}
                          onChange={(e) =>
                            updateCartItem(c.product_id, "price", e.target.value)
                          }
                          style={{ width: 110 }}
                        />
                      </td>
                      <td>₹{(itemPrice * c.quantity).toFixed(2)}</td>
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
