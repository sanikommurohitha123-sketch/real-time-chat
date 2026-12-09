import { useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound } from "lucide-react";
import api from "../services/api";

interface ForgotPasswordResponse {
  message: string;
  resetUrl?: string;
}

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [resetPath, setResetPath] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatusMessage("");
    setResetPath("");
    setLoading(true);

    try {
      const response = await api.post<ForgotPasswordResponse>(
        "/auth/forgot-password",
        { email: email.trim() }
      );

      setStatusMessage(response.data.message);

      if (response.data.resetUrl) {
        try {
          const parsed = new URL(response.data.resetUrl);
          setResetPath(`${parsed.pathname}${parsed.search}`);
        } catch {
          setResetPath(response.data.resetUrl);
        }
      }
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Unable to process password reset request.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <form className="auth-card" onSubmit={handleSubmit}>
        <div className="auth-logo">
          <KeyRound size={26} />
        </div>
        <h1>Forgot Password</h1>
        <p className="auth-subtitle">
          Enter your email address to receive a password reset link
        </p>

        {error && <div className="error">{error}</div>}

        {statusMessage && <div className="success-box">{statusMessage}</div>}

        {resetPath && (
          <div className="demo-reset-box">
            <p>Demo reset link (expires in 15 minutes):</p>
            <Link to={resetPath} className="demo-reset-link">
              Reset Password Now →
            </Link>
          </div>
        )}

        <label htmlFor="forgot-email">Email Address</label>
        <input
          id="forgot-email"
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />

        <button type="submit" className="auth-submit-btn" disabled={loading}>
          {loading ? "Generating reset link..." : "Send Reset Link"}
        </button>

        <p className="auth-footer">
          Remembered your password? <Link to="/login">Back to Sign In</Link>
        </p>
      </form>
    </div>
  );
}

export default ForgotPassword;
