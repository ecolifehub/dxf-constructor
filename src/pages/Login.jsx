import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogIn, Mail, Lock, Loader2, ShieldCheck } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (login) {
        await login(email, password);
      } else {
        await base44.auth.loginViaEmailPassword(email, password);
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message || "İstifadəçi adı və ya şifrə yanlışdır");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAdminLogin = async () => {
    setError("");
    setLoading(true);
    try {
      if (login) {
        await login("admin@ecolife.az", "admin");
      } else {
        await base44.auth.loginViaEmailPassword("admin@ecolife.az", "admin");
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message || "Giriş uğursuz oldu");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      icon={LogIn}
      title="Sistemə Giriş"
      subtitle="DXF Konstruktor profilinizə daxil olun"
      footer={
        <>
          Hesabınız yoxdur?{" "}
          <Link to="/register" className="text-primary font-medium hover:underline">
            Yeni hesab yarat
          </Link>
        </>
      }
    >
      {/* Quick Admin Access Button */}
      <Button
        type="button"
        variant="default"
        className="w-full h-12 text-sm font-medium mb-4 bg-slate-900 hover:bg-slate-800 text-white shadow-sm flex items-center justify-center gap-2"
        onClick={handleQuickAdminLogin}
        disabled={loading}
      >
        <ShieldCheck className="w-5 h-5 text-emerald-400" />
        Sürətli Giriş (Admin Rejimi)
      </Button>

      <div className="relative mb-6">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-3 text-muted-foreground">və ya email ilə</span>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="admin@ecolife.az"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Şifrə</Label>
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              Şifrəni unutmusunuz?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <Button type="submit" className="w-full h-12 font-medium" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Daxil olunur...
            </>
          ) : (
            "Daxil ol"
          )}
        </Button>

        <p className="text-xs text-center text-muted-foreground mt-3">
          Defolt Admin: <span className="font-mono text-slate-700">admin@ecolife.az</span> / <span className="font-mono text-slate-700">admin</span>
        </p>
      </form>
    </AuthLayout>
  );
}
