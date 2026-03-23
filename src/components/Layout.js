import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";

const themes = [
  { value: "theme-light", label: "Modern Light" },
  { value: "theme-dark", label: "Dark Graphite" },
  { value: "theme-ocean", label: "Ocean Blue" },
  { value: "theme-emerald", label: "Emerald Business" },
];

function Layout({ children }) {
  const location = useLocation();
  const isLoginPage = location.pathname === "/login";

  const [theme, setTheme] = useState(
    localStorage.getItem("ims-theme") || "theme-light",
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("ims-theme", theme);
  }, [theme]);

  if (isLoginPage) {
    return <div className="login-shell">{children}</div>;
  }

  return (
    <div className="app-shell">
      <Sidebar />

      <main className="main-shell">
        <header className="topbar">
          <div>
            {/* <p className="eyebrow">SHREE KRISHNA ENTERPRISES</p> */}
            <h1 className="topbar-title">SHREE KRISHNA ENTERPRISES</h1>
          </div>

          <div className="topbar-actions">
            <label className="field-label" htmlFor="themeSelect">
              Theme
            </label>
            <select
              id="themeSelect"
              className="input premium-select"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
            >
              {themes.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        <section className="page-wrap">{children}</section>
      </main>
    </div>
  );
}

export default Layout;