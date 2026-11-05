import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import { tr } from "@/lib/i18n";

const UserNotRegisteredError = () => {
  const { logout } = useAuth();
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-b from-white to-slate-50">
      <div className="max-w-md w-full p-8 bg-white rounded-lg shadow-lg border border-slate-100">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 mb-6 rounded-full bg-orange-100">
            <svg className="w-8 h-8 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-slate-900 mb-4">{tr("Доступ ограничен")}</h1>
          <p className="text-slate-600 mb-8">
            {tr("Ваша учётная запись ожидает подтверждения администратором. Обратитесь к администратору приложения для получения доступа.")}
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
};

export default UserNotRegisteredError;