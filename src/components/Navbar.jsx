import { Link, NavLink, useNavigate } from "react-router-dom";
import { useContext, useState } from "react";
import { CartContext } from "../contexts/cartContext";
import { WishListContext } from "../contexts/wishListContext";
import { ComparisonContext } from "../contexts/comparisonContext";
import { AuthContext } from "../contexts/authContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  getDefaultAdminRoute,
  isStaffRole,
  isUserActive,
} from "../utils/rolePermissions";
import SearchBar from "./SearchBar";
import ThemeToggle from "./ThemeToggle";

function Navbar() {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user, logout } = useContext(AuthContext);
  const { settings } = useContext(StoreSettingsContext);
  const { cart } = useContext(CartContext);
  const { wishList } = useContext(WishListContext);
  const { compareList } = useContext(ComparisonContext);
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  return (
    <nav className="site-chrome sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 px-4 py-3 shadow-sm backdrop-blur-xl md:px-8">
      <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-4 max-[360px]:flex-wrap">
        <div className="min-w-0 max-w-[35%] shrink sm:max-w-[18rem]">
          <Link to="/" className="inline-flex min-w-0 max-w-full items-center gap-2.5">
          {settings.storeLogo && (
            <img
              src={settings.storeLogo}
              alt={`${settings.storeName} logo`}
              className="h-8 w-8 rounded-lg object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )}
            <span className="min-w-0 truncate text-xl font-black tracking-tight text-slate-950 md:text-2xl" title={settings.storeName || "My Store"}>{settings.storeName || "My Store"}</span>
          </Link>
        </div>
        <SearchBar
          className="max-w-[calc(100%-5rem)] sm:min-w-[12rem] sm:max-w-md md:min-w-[11rem] lg:flex lg:max-w-xl max-[360px]:order-3 max-[360px]:basis-full max-[360px]:max-w-full"
          onSearch={() => setMobileMenuOpen(false)}
        />
        <div className="flex shrink-0 items-center gap-2 max-[360px]:order-2">
          <ThemeToggle />
          <button
            type="button"
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-lg transition md:hidden ${
              mobileMenuOpen
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:text-blue-700"
            }`}
            aria-expanded={mobileMenuOpen}
            aria-controls="store-navigation-links"
            onClick={() => setMobileMenuOpen((isOpen) => !isOpen)}
          >
            <span className="sr-only">{mobileMenuOpen ? "Close menu" : "Open menu"}</span>
            <span aria-hidden="true">{mobileMenuOpen ? "✕" : "☰"}</span>
          </button>
        </div>
      </div>

      <div
        className={`mx-auto mt-2 w-full max-w-[1280px] items-stretch gap-1 border-t border-slate-100 pt-2 md:flex md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-1 lg:flex-nowrap lg:gap-1.5 ${
          mobileMenuOpen ? "flex max-h-[70vh] flex-col overflow-y-auto" : "hidden"
        }`}
        id="store-navigation-links"
      >
        <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/" onClick={() => setMobileMenuOpen(false)}>Home</NavLink>
        <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/products" onClick={() => setMobileMenuOpen(false)}>Products</NavLink>
        <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/cart" onClick={() => setMobileMenuOpen(false)}>
          Cart
          <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[11px] font-black text-white">{cartCount}</span>
        </NavLink>{" "}
        <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/wishlist" onClick={() => setMobileMenuOpen(false)}>
          Wishlist
          <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[11px] font-black text-white">{wishList.length}</span>
        </NavLink>
        <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/compare" onClick={() => setMobileMenuOpen(false)}>
          Compare
          <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[11px] font-black text-white">{compareList.length}</span>
        </NavLink>
        <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/orders" onClick={() => setMobileMenuOpen(false)}>Orders</NavLink>
        {user && isUserActive(user) && isStaffRole(user.role) && (
          <Link className="inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3" to={getDefaultAdminRoute(user)} onClick={() => setMobileMenuOpen(false)}>Admin Panel</Link>
        )}
        {user ? (
          <details className="group relative">
            <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 group-open:bg-blue-50 group-open:text-blue-700">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-sm font-black text-blue-700" aria-hidden="true">
                {(user.name || "A").trim().charAt(0).toUpperCase()}
              </span>
              <span className="max-w-28 truncate">{user.name || "My account"}</span>
              <span className="transition group-open:rotate-180" aria-hidden="true">⌄</span>
            </summary>
            <div className="absolute right-0 top-full z-[60] mt-2 flex min-w-56 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
              <p className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">Signed in as <strong className="font-bold text-slate-700">{user.name}</strong></p>
              <Link className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700" to="/orders">My orders</Link>
              <button
                className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                type="button"
                onClick={() => {
                  logout();
                  navigate("/login");
                  setMobileMenuOpen(false);
                }}
              >
                Log out
              </button>
            </div>
          </details>
        ) : (
          <>
            <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/login" onClick={() => setMobileMenuOpen(false)}>Login</NavLink>
            <NavLink className={({ isActive }) => `inline-flex w-full items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-blue-50 hover:text-blue-700 md:w-auto md:px-2 lg:px-3 ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600"}`} to="/register" onClick={() => setMobileMenuOpen(false)}>Register</NavLink>
          </>
        )}
      </div>
    </nav>
  );
}

export default Navbar;
