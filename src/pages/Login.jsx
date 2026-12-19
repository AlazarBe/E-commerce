import { useState, useContext } from "react";
import { AuthContext } from "../contexts/authContext";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { getPostLoginRedirect } from "../utils/rolePermissions";
import Button from "../components/ui/Button";
import FormField from "../components/ui/FormField";
import AlertMessage from "../components/ui/AlertMessage";

function Login() {
  const { login, authReady, authInitializationError, needsAdminSetup } =
    useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [formData, setFormData] = useState({
    email: location.state?.email || "",
    password: "",
  });

  const [message, setMessage] = useState(location.state?.setupMessage || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.email.trim() || !formData.password) {
      setMessage("Please fill in all fields.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await login(
        formData.email.trim().toLowerCase(),
        formData.password
      );

      setMessage(result.message);

      if (result.success) {
        const target = getPostLoginRedirect(result.user, location.state?.from);
        navigate(target, { replace: true });
      }
    } catch {
      setMessage("Sign-in could not be completed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-80px)] w-full max-w-md items-center px-5 py-12">
      <div className="w-full rounded-3xl border border-slate-200/80 bg-white p-7 shadow-[0_20px_50px_rgba(15,23,42,0.10)] sm:p-9">
        <h1 className="mb-6 text-center text-3xl font-black tracking-tight text-slate-950">Login</h1>
        {!authReady && (
          <p className="mb-4 mt-1 rounded-xl bg-slate-50 px-4 py-3 text-center text-sm text-slate-600" role="status">
            {authInitializationError || "Preparing account credentials..."}
          </p>
        )}

        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <FormField
            label="Email address"
            type="email"
            placeholder="Email Address"
            autoComplete="username"
            required
            value={formData.email}
            onChange={(e) =>
              setFormData({ ...formData, email: e.target.value })
            }
          />

          <FormField
            label="Password"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            required
            value={formData.password}
            onChange={(e) =>
              setFormData({ ...formData, password: e.target.value })
            }
          />

          <Button type="submit" loading={isSubmitting} disabled={!authReady}>
            {isSubmitting ? "Signing in..." : "Login"}
          </Button>
          {message && <AlertMessage>{message}</AlertMessage>}
        </form>
        {needsAdminSetup && (
          <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-slate-700">
            <p className="font-bold text-slate-900">First-run demo setup</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              No administrator account exists in this browser yet.
            </p>
            <Link
              to="/admin-setup"
              className="mt-2 inline-flex font-bold text-blue-700 hover:underline"
            >
              Initialize first Super Admin →
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

export default Login;
