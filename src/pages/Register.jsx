import { useState, useContext } from "react";
import { AuthContext } from "../contexts/authContext";
import { useNavigate } from "react-router-dom";
import Button from "../components/ui/Button";
import FormField from "../components/ui/FormField";
import AlertMessage from "../components/ui/AlertMessage";
function Register() {
  const { register, authReady, authInitializationError } = useContext(AuthContext);
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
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
      const result = await register({
        name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        role: "customer",
      });
      setMessage(result.message);
      if (result.success) {
        navigate("/login");
      }
    } catch {
      setMessage("Registration could not be completed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };
  return (
    <main className="mx-auto flex min-h-[calc(100vh-80px)] w-full max-w-md items-center px-5 py-12">
      <div className="w-full rounded-3xl border border-slate-200/80 bg-white p-7 shadow-[0_20px_50px_rgba(15,23,42,0.10)] sm:p-9">
      <h1 className="mb-6 text-center text-3xl font-black tracking-tight text-slate-950">Create Account</h1>
      {!authReady && (
        <p className="mb-4 mt-1 rounded-xl bg-slate-50 px-4 py-3 text-center text-sm text-slate-600" role="status">
          {authInitializationError || "Preparing account credentials..."}
        </p>
      )}

      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <FormField
          label="Full name"
          type="text"
          placeholder="Full Name"
          required
          value={formData.name}
          onChange={(e) =>
            setFormData({ ...formData, name: e.target.value })
          }
        />

        <FormField
          label="Email address"
          type="email"
          placeholder="Email Address"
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
            setFormData({
              ...formData,
              confirmPassword: e.target.value,
            })
          }
        />

        <Button type="submit" loading={isSubmitting} disabled={!authReady}>
          {isSubmitting ? "Creating account..." : "Create Account"}
        </Button>
        {message && <AlertMessage>{message}</AlertMessage>}

      </form>
      </div>
    </main>
  );
}

export default Register;