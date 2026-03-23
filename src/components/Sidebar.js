import { NavLink } from "react-router-dom";
import logo from "./logo2.jpg";

function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-badge">
          <img src={logo} alt="Logo" />
        </div>
      </div>

      <nav className="sidebar-nav">
        <NavItem to="/" label="Dashboard" />
        <NavItem to="/products" label="Products" />
        <NavItem to="/customers" label="Customers" />
        <NavItem to="/sales" label="Sales" />
        <NavItem to="/reports" label="Sales Reports" />
        <NavItem to="/purchase" label="Raw Purchase" />
        <NavItem to="/purchase-reports" label="Purchase Reports" />
        <NavItem to="/settings" label="Settings" />
      </nav>

      <button
        className="btn btn-danger sidebar-logout"
        onClick={() => {
          localStorage.removeItem("auth");
          window.location.reload();
        }}
      >
        Logout
      </button>
    </aside>
  );
}

const NavItem = ({ to, label }) => (
  <NavLink
    to={to}
    className={({ isActive }) =>
      `sidebar-link ${isActive ? "sidebar-link-active" : ""}`
    }
  >
    {label}
  </NavLink>
);

export default Sidebar;
