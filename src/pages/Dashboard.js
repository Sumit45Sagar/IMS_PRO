import { useState, useEffect } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  ResponsiveContainer,
} from "recharts";

function Dashboard() {
  const [period, setPeriod] = useState("week");
  const [data, setData] = useState({
    revenue: 0,
    baseRevenue: 0,
    totalProducts: 0,
    lowStock: [],
    recentSales: [],
    topProducts: [],
    salesTrend: [],
  });

  useEffect(() => {
    const loadDashboard = async () => {
      const res = await window.api.getDashboard({ period });
      setData(res);
    };

    loadDashboard();
  }, [period]);

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Dashboard Overview</h2>
          <p className="page-sub">Live revenue, stock alerts, and sales performance.</p>
        </div>
        <div className="action-row">
          <select className="input premium-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
          <span className="badge">Updated: {new Date().toLocaleDateString()}</span>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="card">
          <p className="kpi-title">Net Sales (Pre-GST)</p>
          <h2 className="kpi-value">₹{Number(data.baseRevenue || 0).toFixed(2)}</h2>
          <p className="kpi-hint">Taxable value before GST</p>
        </div>

        <div className="card">
          <p className="kpi-title">Total Revenue</p>
          <h2 className="kpi-value">₹{Number(data.revenue || 0).toFixed(2)}</h2>
          <p className="kpi-hint">All recorded sales (GST inclusive)</p>
        </div>

        <div className="card">
          <p className="kpi-title">GST Collected</p>
          <h2 className="kpi-value">₹{Number(data.taxCollected || 0).toFixed(2)}</h2>
          <p className="kpi-hint">CGST + SGST on sales</p>
        </div>

        <div className="card">
          <p className="kpi-title">Total Products</p>
          <h2 className="kpi-value">{data.totalProducts}</h2>
          <p className="kpi-hint">Active inventory items</p>
        </div>

        <div className="card">
          <p className="kpi-title">Low Stock Alerts</p>
          <h2 className="kpi-value">{data.lowStock.length}</h2>
          <p className="kpi-hint">Needs replenishment</p>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 14 }}>
        <div className="card chart-box">
          <h3>Top Selling Products</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={data.topProducts}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="name" hide={data.topProducts.length > 7} />
              <YAxis />
              <Tooltip />
              <Bar dataKey="sold" fill="var(--primary)" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card chart-box">
          <h3>Sales Trend (Last 7 Days)</h3>
          {data.salesTrend.length === 0 ? (
            <p className="empty">No trend data available</p>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={data.salesTrend}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => new Date(d).toLocaleDateString()}
                />
                <YAxis />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="total"
                  stroke="var(--accent)"
                  strokeWidth={3}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Recent Sales</h3>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Base (₹)</th>
                <th>GST (₹)</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {data.recentSales.length === 0 ? (
                <tr>
                  <td colSpan="5" className="empty">
                    No recent sales
                  </td>
                </tr>
              ) : (
                data.recentSales.map((s) => (
                  <tr key={s.id}>
                    <td>{s.invoice_no || `INV-${s.id}`}</td>
                    <td>{s.customer || "Walk-in"}</td>
                    <td>₹{Number(s.base_total || 0).toFixed(2)}</td>
                    <td>₹{Number(s.gst_total || 0).toFixed(2)}</td>
                    <td>₹{Number(s.total || 0).toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="page-head" style={{ marginBottom: 10 }}>
          <h3>Low Stock Alert</h3>
          <span className="badge badge-danger">Critical Monitoring</span>
        </div>

        {data.lowStock.length === 0 ? (
          <p className="empty">All products are sufficiently stocked.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Available Qty</th>
                </tr>
              </thead>
              <tbody>
                {data.lowStock.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default Dashboard;
