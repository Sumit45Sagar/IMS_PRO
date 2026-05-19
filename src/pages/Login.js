import { useState } from "react";
import { useNavigate } from "react-router-dom";

function Login() {
  const [form, setForm] = useState({
    username: "",
    password: "",
  });

  const navigate = useNavigate();

  const handleLogin = async () => {
    const res = await window.api.login(form);

    if (res.success) {
      localStorage.setItem("auth", "true");
      navigate("/");
    } else {
      alert("Invalid credentials");
    }
  };

return (
  <div className="login-shell">
    <div className="card login-card">
      <p className="eyebrow">Welcome Back</p>
      <h2 className="login-title">Shree Krishna Enterprises</h2>
      <p className="login-sub">Sign in to manage stock, invoices, and customer activity.</p>

      <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
        <input
          className="input"
          placeholder="Username"
          value={form.username}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, username: e.target.value }))
          }
        />

        <input
          className="input"
          type="password"
          placeholder="Password"
          value={form.password}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, password: e.target.value }))
          }
        />

        <button className="btn" onClick={handleLogin}>
          Login
        </button>
      </div>
    </div>
  </div>
);
}

export default Login;