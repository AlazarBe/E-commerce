import { useLocation } from "react-router-dom";
import { Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import Products from "./pages/Products";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import ProductDetails from "./pages/ProductDetails";
import Login from "./pages/Login";
import AdminSetup from "./pages/AdminSetup";
import OrderStatus from "./pages/OrderStatus";
import Register from "./pages/Register";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import WishList from "./pages/WishList";
import Compare from "./pages/Compare";
import OrderHistory from "./pages/OrderHistory";
import OrderDetails from "./pages/OrderDetails";
import OrderInvoicePage from "./pages/OrderInvoicePage";
import AdminLayout from "./admin/AdminLayout";
import AdminDashboard from "./admin/AdminDashboard";
import AdminProducts from "./admin/AdminProducts";
import AdminOrders from "./admin/AdminOrders";
import AdminCustomers from "./admin/AdminCustomers";
import AdminCustomerDetails from "./admin/AdminCustomerDetails";
import AdminSettings from "./admin/AdminSettings";
import AdminUsers from "./admin/AdminUsers";
import AdminActivityLogs from "./admin/AdminActivityLogs";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import RequirePermission from "./components/RequirePermission";
import GuestRoute from "./components/GuestRoute";
import AdminQuestions from "./admin/AdminQuestions";
import AdminReviews from "./admin/AdminReviews";
import NotFound from "./pages/NotFound";
import { PERMISSIONS } from "./utils/rolePermissions";
function App() {

  const location = useLocation()
  const isAdminRoute = location.pathname.startsWith('/admin');

  return (
    <>
      {!isAdminRoute && <Navbar />}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route
          path="/products"
          element={<Products key={location.search} routeSearch={location.search} />}
        />
        <Route path="/products/:id" element={<ProductDetails />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/wishlist" element={<WishList />} />
        <Route path="/product-details" element={<ProductDetails />} />
        <Route path="/compare" element={<Compare />} />
        <Route
          path="/login"
          element={
            <GuestRoute>
              <Login />
            </GuestRoute>
          }
        />

        <Route
          path="/register"
          element={
            <GuestRoute>
              <Register />
            </GuestRoute>
          }
        />
        <Route
          path="/admin-setup"
          element={
            <GuestRoute>
              <AdminSetup />
            </GuestRoute>
          }
        />

        <Route element={<ProtectedRoute />}>
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route
                index
                element={
                  <RequirePermission
                    permission={PERMISSIONS.VIEW_DASHBOARD}
                    redirectToDefault
                  >
                    <AdminDashboard />
                  </RequirePermission>
                }
              />
              <Route
                path="products"
                element={
                  <RequirePermission permission={PERMISSIONS.MANAGE_PRODUCTS}>
                    <AdminProducts />
                  </RequirePermission>
                }
              />
              <Route
                path="orders"
                element={
                  <RequirePermission permission={PERMISSIONS.VIEW_ORDERS}>
                    <AdminOrders />
                  </RequirePermission>
                }
              />
              <Route
                path="customers"
                element={
                  <RequirePermission permission={PERMISSIONS.VIEW_CUSTOMERS}>
                    <AdminCustomers />
                  </RequirePermission>
                }
              />
              <Route
                path="customers/:customerId"
                element={
                  <RequirePermission permission={PERMISSIONS.VIEW_CUSTOMERS}>
                    <AdminCustomerDetails />
                  </RequirePermission>
                }
              />
              <Route
                path="orders/:id/invoice"
                element={
                  <RequirePermission permission={PERMISSIONS.VIEW_INVOICES}>
                    <OrderInvoicePage isAdminView />
                  </RequirePermission>
                }
              />
              <Route
                path="questions"
                element={
                  <RequirePermission permission={PERMISSIONS.MANAGE_QUESTIONS}>
                    <AdminQuestions />
                  </RequirePermission>
                }
              />
              <Route
                path="reviews"
                element={
                  <RequirePermission permission={PERMISSIONS.MANAGE_REVIEWS}>
                    <AdminReviews />
                  </RequirePermission>
                }
              />
              <Route
                path="users"
                element={
                  <RequirePermission permission={PERMISSIONS.MANAGE_USERS}>
                    <AdminUsers />
                  </RequirePermission>
                }
              />
              <Route
                path="activity-logs"
                element={
                  <RequirePermission permission={PERMISSIONS.VIEW_ACTIVITY_LOGS}>
                    <AdminActivityLogs />
                  </RequirePermission>
                }
              />
              <Route
                path="settings"
                element={
                  <RequirePermission permission={PERMISSIONS.MANAGE_SETTINGS}>
                    <AdminSettings />
                  </RequirePermission>
                }
              />
            </Route>
          </Route>
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/orders" element={<OrderHistory />} />
          <Route path="/orders/:id" element={<OrderDetails />} />
          <Route path="/orders/:id/invoice" element={<OrderInvoicePage />} />
          <Route path="/order-success/:id" element={<OrderStatus />} />
          <Route path="/order-success" element={<OrderStatus />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
      {!isAdminRoute && <Footer />}
    </>
  );
}

export default App;
