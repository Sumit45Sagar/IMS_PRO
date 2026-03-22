import { NavLink } from "react-router-dom";

function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-badge">SK</div>
        <div>
          <h2>IMS Pro</h2>
          <p className="brand-sub">Business Edition</p>
        </div>
      </div>

      <nav className="sidebar-nav">
        <NavItem to="/" label="Dashboard" />
        <NavItem to="/products" label="Products" />
        <NavItem to="/sales" label="Sales" />
        <NavItem to="/reports" label="Reports" />
        <NavItem to="/settings" label="Settings" />
        <NavItem to="/customers" label="Customers" />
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
