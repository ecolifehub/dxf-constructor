import { Toaster } from "@/components/ui/toaster"
import { DialogHost } from "@/lib/dialogs"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import ProtectedRoute from '@/components/ProtectedRoute';
import { isSupabaseConfigured } from '@/lib/supabase';
import { BASE_URL } from '@/lib/appUrl';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
// Add page imports here
import DatasheetConstructor from './pages/DatasheetConstructor';
import UserManagement from './pages/UserManagement';

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <Routes>
      {isSupabaseConfigured && (
        <>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </>
      )}
      {/* Without Supabase, /login is the server page and accounts live in data/users.txt. */}
      <Route element={<ProtectedRoute unauthenticatedElement={isSupabaseConfigured ? <Navigate to="/login" replace /> : null} />}>
        <Route path="/" element={<DatasheetConstructor />} />
        {isSupabaseConfigured && <Route path="/users" element={<UserManagement />} />}
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router basename={BASE_URL.replace(/\/$/, "")}>
          <ScrollToTop />
          <AuthenticatedApp />
        </Router>
        <Toaster />
        <DialogHost />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App