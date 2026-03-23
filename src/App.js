// import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import Layout from "./components/Layout";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import Sales from "./pages/Sales";
import Reports from "./pages/Reports";
import PurchaseReports from "./pages/PurchaseReports";
import Settings from "./pages/Settings";
import Customers from "./pages/Customers";
import Purchase from "./pages/Purchase";

function PrivateRoute({ children }) {
  const isAuth = localStorage.getItem("auth") === "true";

  return isAuth ? children : <Navigate to="/login" replace />;
}

function App() {
  const isAuth = localStorage.getItem("auth") === "true";

  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route
            path="/login"
            element={isAuth ? <Navigate to="/" replace /> : <Login />}
          />

          <Route
            path="/"
            element={
              <PrivateRoute>
                <Dashboard />
              </PrivateRoute>
            }
          />

          <Route
            path="/products"
            element={
              <PrivateRoute>
                <Products />
              </PrivateRoute>
            }
          />

          <Route
            path="/sales"
            element={
              <PrivateRoute>
                <Sales />
              </PrivateRoute>
            }
          />

          <Route
            path="/reports"
            element={
              <PrivateRoute>
                <Reports />
              </PrivateRoute>
            }
          />

          <Route
            path="/purchase-reports"
            element={
              <PrivateRoute>
                <PurchaseReports />
              </PrivateRoute>
            }
          />

          <Route
            path="/settings"
            element={
              <PrivateRoute>
                <Settings />
              </PrivateRoute>
            }
          />

          <Route
          path="/customers"
          element={
            <PrivateRoute>
              <Customers />
            </PrivateRoute>
          }
        />
        <Route
          path="/purchase"
          element={
            <PrivateRoute>
              <Purchase />
            </PrivateRoute>
          }
        />
        </Routes> 
               
      </Layout>
    </HashRouter>
  );
}

export default App;

