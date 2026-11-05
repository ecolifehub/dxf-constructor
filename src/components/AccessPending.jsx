import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Clock } from 'lucide-react';
import { tr } from "@/lib/i18n";

export default function AccessPending() {
  const { user, logout } = useAuth();
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-b from-white to-slate-50">
      <div className="max-w-md w-full p-8 bg-white rounded-lg shadow-lg border border-slate-100">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 mb-6 rounded-full bg-amber-100">
            <Clock className="w-8 h-8 text-amber-600" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-3">{tr("Ожидание подтверждения доступа")}</h1>
          <p className="text-slate-600 mb-6">
            {tr("Ваша заявка отправлена администратору. После подтверждения вы получите уведомление на почту")}
            {user?.email ? ` (${user.email})` : ''} {tr("и сможете пользоваться программой.")}
          </p>
          <div className="p-4 bg-slate-50 rounded-md text-sm text-slate-600 text-left">
            <p>{tr("Если вы считаете, что это ошибка:")}</p>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>{tr("Проверьте, что вы вошли под правильной учётной записью")}</li>
              <li>{tr("Свяжитесь с администратором для подтверждения доступа")}</li>
              <li>{tr("Выйдите и войдите снова")}</li>
            </ul>
          </div>
          <button
            onClick={() => logout(true)}
            className="mt-6 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-700 transition-colors"
          >
            {tr("Выйти")}
          </button>
        </div>
      </div>
    </div>
  );
}