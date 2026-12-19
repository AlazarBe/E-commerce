import { useContext, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import Button from "../components/ui/Button";
import FormField from "../components/ui/FormField";
import AlertMessage from "../components/ui/AlertMessage";

function AdminSetup() {
  const {
    initializeFirstAdmin,
    needsAdminSetup,
    authReady,
    authInitializationError,
  } = useContext(AuthContext);
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (authReady && !authInitializationError && !needsAdminSetup) {
    return <Navigate to="/login" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (Object.values(formData).some((value) => !value.trim())) {
      setMessage("Please fill in all fields.");
      return;
    }

    if (formData.password.length < 8) {
      setMessage("Password must be at least 8 characters.");
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedEmail = formData.email.trim().toLowerCase();
      const result = await initializeFirstAdmin({
        name: formData.name.trim(),
        email: normalizedEmail,
        password: formData.password,
      });
      setMessage(result.message);
      if (result.success) {
        navigate("/login", {
          replace: true,
          state: {
            email: normalizedEmail,
            setupMessage: result.message,
          },
        });
      }
    } catch {
      setMessage("Super Admin setup could not be completed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-80px)] w-full max-w-md items-center px-5 py-12">
      <div className="w-full rounded-3xl border border-slate-200/80 bg-white p-7 shadow-[0_20px_50px_rgba(15,23,42,0.10)] sm:p-9">
        <p className="mb-2 text-center text-xs font-black uppercase tracking-[0.16em] text-blue-700">
          First-Run Demo Setup
        </p>
        <h1 className="mb-2 text-center text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
          Initialize Super Admin
        </h1>
        <p className="mb-6 text-center text-sm leading-relaxed text-slate-600">
          No administrator exists in this browser yet. Create the first Super
          Admin account to access the Admin Panel. Once created, this setup
          route is locked.
        </p>

        {!authReady && (
          <p
            className="mb-4 mt-1 rounded-xl bg-slate-50 px-4 py-3 text-center text-sm text-slate-600"
            role="status"
          >
            {authInitializationError || "Preparing account credentials..."}
          </p>
        )}

        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <FormField
            label="Full name"
            type="text"
            placeholder="Store Administrator"
            required
            value={formData.name}
            onChange={(e) =>
              setFormData({ ...formData, name: e.target.value })
            }
          />

          <FormField
            label="Admin email address"
            type="email"
            placeholder="admin@mystore.local"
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
            placeholder="At least 8 characters"
            autoComplete="new-password"
            required
            value={formData.password}
            onChange={(e) =>
              setFormData({ ...formData, password: e.target.value })
            }
          />

          <FormField
            label="Confirm password"
            type="password"
            placeholder="Confirm Password"
            autoComplete="new-password"
            required
            value={formData.confirmPassword}
            onChange={(e) =>
              setFormData({ ...formData, confirmPassword: e.target.value })
            }
          />

          <Button type="submit" loading={isSubmitting} disabled={!authReady}>
            {isSubmitting ? "Initializing..." : "Create Super Admin"}
          </Button>
          {message && <AlertMessage>{message}</AlertMessage>}
        </form>

        <p className="mt-5 text-center text-sm text-slate-600">
          Already have an account?{" "}
          <Link to="/login" className="font-bold text-blue-700 hover:underline">
            Back to Login
          </Link>
        </p>
      </div>
    </main>
  );
}

export default AdminSetup;
