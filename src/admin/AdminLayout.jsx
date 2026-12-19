import { useContext, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import { StoreSettingsContext } from "../contexts/storeSettingsContext";
import {
  getPermittedNavItems,
  getRoleLabel,
  normalizeRole,
} from "../utils/rolePermissions";
import "./Admin.css";
import ThemeToggle from "../components/ThemeToggle";

const ADMIN_PAGE_LABELS = {
  products: "Products",
  orders: "Orders",
  customers: "Customers",
  questions: "Customer Questions",
  reviews: "Customer Reviews",
  users: "Staff & Roles",
  "activity-logs": "Activity Logs",
  settings: "Store Settings",
};

function getAdminBreadcrumbs(pathname) {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) return [];

  const section = segments[1];
  const breadcrumbs = [
    { label: "Dashboard", to: "/admin" },
    {
      label: ADMIN_PAGE_LABELS[section] || "Admin",
      to: `/admin/${section}`,
    },
  ];

  if (section === "customers" && segments.length > 2) {
    breadcrumbs.push({ label: "Customer Details" });
  } else if (section === "orders" && segments.length > 2) {
    breadcrumbs.push({
      label: segments[3] === "invoice" ? "Invoice" : "Order Details",
    });
  }

  return breadcrumbs;
}

function getUserInitials(name) {
  if (!name) return "ST";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useContext(AuthContext);
  const { settings } = useContext(StoreSettingsContext);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(width < 48rem)").matches
  );
  const sidebarRef = useRef(null);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousSidebarOpen = useRef(sidebarOpen);

  const navItems = getPermittedNavItems(user);
  const userRole = normalizeRole(user?.role);
  const breadcrumbs = getAdminBreadcrumbs(location.pathname);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(width < 48rem)");
    const updateViewport = () => {
      setIsMobile(mobileQuery.matches);
      if (!mobileQuery.matches) setSidebarOpen(false);
    };

    updateViewport();
    mobileQuery.addEventListener("change", updateViewport);
    return () => mobileQuery.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    if (isMobile && sidebarOpen) {
      closeButtonRef.current?.focus();
    } else if (isMobile && previousSidebarOpen.current) {
      menuButtonRef.current?.focus();
    }

    previousSidebarOpen.current = sidebarOpen;
  }, [isMobile, sidebarOpen]);

  const closeSidebar = () => setSidebarOpen(false);

  const handleSidebarKeyDown = (event) => {
    if (!isMobile || !sidebarOpen) return;

    if (event.key === "Escape") {
      event.preventDefault();
      closeSidebar();
      return;
    }

    if (event.key !== "Tab") return;

    const focusableElements = Array.from(
      sidebarRef.current?.querySelectorAll("a[href], button:not([disabled])") ?? []
    ).filter((element) => element.checkVisibility());
    const firstElement = focusableElements[0];
    const lastElement = focusableElements.at(-1);

    if (event.shiftKey && document.activeElement === firstElement) {
      event.preventDefault();
      lastElement?.focus();
    } else if (!event.shiftKey && document.activeElement === lastElement) {
      event.preventDefault();
      firstElement?.focus();
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="admin-layout flex min-h-screen overflow-x-clip bg-slate-100">
      {sidebarOpen && (
        <button
          type="button"
          className="admin-sidebar-backdrop fixed inset-0 z-50 border-0 bg-slate-900/50 md:hidden"
          aria-label="Close admin navigation"
          aria-hidden="true"
          tabIndex={-1}
          onClick={closeSidebar}
        />
      )}

      <aside
        ref={sidebarRef}
        id="admin-sidebar"
        className={`admin-sidebar flex min-h-screen w-[min(280px,86vw)] shrink-0 flex-col border-r border-slate-800 bg-slate-900 px-[18px] py-6 text-white md:sticky md:top-0 md:h-screen md:w-[260px]${sidebarOpen ? " is-open" : ""}`}
        aria-hidden={isMobile && !sidebarOpen}
        inert={isMobile && !sidebarOpen}
        onKeyDown={handleSidebarKeyDown}
      >
        <div className="admin-brand-row flex items-start justify-between gap-3">
          <h2 className="m-0 mb-7 text-[19px] font-extrabold leading-[1.3] tracking-[-0.02em] text-slate-50">{settings.storeName || "MyStore"} Admin</h2>
          <button
            type="button"
            className="admin-sidebar-close hidden h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-[22px] leading-none text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 max-md:inline-flex"
            aria-label="Close admin navigation"
            ref={closeButtonRef}
            onClick={closeSidebar}
          >
            ×
          </button>
        </div>

        <nav className="flex flex-col gap-1.5" aria-label="Admin navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={Boolean(item.end)}
              className="flex min-h-[42px] items-center rounded-[9px] border border-transparent px-3 py-2.5 text-sm font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 [&.active]:border-blue-500 [&.active]:bg-blue-700 [&.active]:text-white"
              onClick={closeSidebar}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-footer mt-auto border-t border-slate-800 pt-6">
          <Link to="/" className="admin-storefront-link block rounded-lg px-3.5 py-2.5 text-[13px] font-semibold text-slate-300 no-underline hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400">
            ← View Storefront
          </Link>
        </div>
      </aside>

      <main className="admin-main min-w-0 flex-1">
        <header className="admin-header sticky top-0 z-20 flex min-h-[76px] items-center justify-between gap-5 border-b border-slate-200 bg-white px-[clamp(18px,3vw,36px)] py-[14px] shadow-[0_1px_3px_rgb(15_23_42_/_5%)] max-md:min-h-[68px] max-md:px-4 max-md:py-3 max-[480px]:items-start max-[480px]:flex-col max-[480px]:gap-2.5">
          <div className="admin-header-leading flex min-w-0 items-center gap-3.5 max-md:gap-2.5">
            <button
              type="button"
              className="admin-sidebar-toggle hidden min-h-[38px] cursor-pointer items-center gap-[7px] rounded-lg border border-slate-300 bg-white px-2.5 py-[7px] text-[13px] font-bold text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 max-md:inline-flex [&_span[aria-hidden=true]]:text-base [&_span[aria-hidden=true]]:text-blue-700"
              ref={menuButtonRef}
              aria-controls="admin-sidebar"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
            >
              <span aria-hidden="true">☰</span>
              <span>Menu</span>
            </button>
            <h2 className="m-0 text-lg font-[750] text-slate-900 max-md:text-base">Admin Panel</h2>
          </div>
          <div className="admin-header-user flex flex-nowrap items-center gap-3 max-md:gap-2 max-[480px]:w-full max-[480px]:justify-end">
            <ThemeToggle />
            <span className="admin-account-avatar inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-blue-100 text-[13px] font-extrabold text-blue-700 max-md:hidden max-[480px]:inline-flex" aria-hidden="true">
              {getUserInitials(user?.name)}
            </span>
            <div className="admin-account-copy flex flex-col items-start gap-[3px] max-[480px]:mr-auto">
              <span className="admin-header-name text-sm font-bold text-slate-900 max-md:text-xs">{user?.name || "Staff"}</span>
              <span className={`role-badge role-${userRole.replace("_", "-")} max-md:text-[10px]`}>
                {getRoleLabel(userRole)}
              </span>
            </div>
            <button
              type="button"
              className="admin-logout-btn cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-all hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 max-md:px-[9px] max-md:py-[6px]"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </header>

        <section className="admin-content mx-auto w-full max-w-[1800px] px-[clamp(18px,3vw,36px)] pt-6 pb-10 max-md:px-4 max-md:pt-[18px] max-md:pb-[30px] max-[480px]:px-3">
          {breadcrumbs.length > 0 && (
            <nav className="admin-breadcrumbs mb-5 text-[13px] text-slate-500" aria-label="Breadcrumb">
              <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0">
                {breadcrumbs.map((breadcrumb, index) => {
                  const isCurrent = index === breadcrumbs.length - 1;
                  return (
                    <li className="inline-flex items-center gap-2" key={`${breadcrumb.label}-${index}`}>
                      {index > 0 && (
                        <span className="admin-breadcrumb-separator text-slate-500" aria-hidden="true">
                          /
                        </span>
                      )}
                      {isCurrent ? (
                        <span className="font-bold text-slate-900" aria-current="page">{breadcrumb.label}</span>
                      ) : (
                        <Link
                          className="font-semibold text-slate-600 no-underline hover:text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                          to={breadcrumb.to}
                        >
                          {breadcrumb.label}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}
          <Outlet />
        </section>
      </main>
    </div>
  );
}

export default AdminLayout;
