import React from 'react';
import { useAuth } from '../context/AuthContext';
import {
  ShieldCheck,
  CheckCircle2,
  Lock,
  Layers,
  FileCheck,
} from 'lucide-react';

export const WorkspaceSecurity: React.FC = () => {
  const { user } = useAuth();
  const permissions = user?.permissions || [];

  // Group permissions by module
  const groupedPermissions: Record<string, string[]> = {};
  permissions.forEach((perm) => {
    const [module] = perm.split('.');
    if (!groupedPermissions[module]) {
      groupedPermissions[module] = [];
    }
    groupedPermissions[module].push(perm);
  });

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
        <div className="flex items-center space-x-3 text-blue-400 mb-2">
          <ShieldCheck className="w-6 h-6" />
          <h2 className="text-xl font-bold text-white">Security &amp; Permissions Matrix</h2>
        </div>
        <p className="text-sm text-slate-400">
          Jaazex ERP role-based access control (RBAC) and security isolation layer for current user.
        </p>
      </div>

      {/* Permissions Breakdown */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Granted Permissions ({permissions.length})
          </h3>
          <span className="text-xs px-2.5 py-1 rounded bg-indigo-500/10 text-indigo-300 font-semibold border border-indigo-500/20">
            Role: {user?.role}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 pt-2">
          {Object.entries(groupedPermissions).map(([mod, perms]) => (
            <div
              key={mod}
              className="bg-slate-800/60 border border-slate-700/60 rounded-lg p-3 space-y-2"
            >
              <div className="flex items-center space-x-2 text-blue-400 font-semibold text-xs capitalize">
                <Layers className="w-3.5 h-3.5" />
                <span>{mod} Module</span>
              </div>
              <ul className="space-y-1">
                {perms.map((p) => (
                  <li key={p} className="text-xs text-slate-300 flex items-center space-x-1.5 font-mono">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400 flex-shrink-0" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Security Architecture Guarantees */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
          <div className="flex items-center space-x-2 text-indigo-400">
            <Lock className="w-5 h-5" />
            <h4 className="font-semibold text-white text-sm">Tenant Isolation Guarantees</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Data isolation is strictly enforced at database and middleware layers.
            Request parameters containing tenant or company IDs are untrusted and actively validated against
            the cryptographically verified JWT claims. Cross-tenant tampering triggers automatic HTTP 403 rejections.
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-3">
          <div className="flex items-center space-x-2 text-emerald-400">
            <FileCheck className="w-5 h-5" />
            <h4 className="font-semibold text-white text-sm">Auditability &amp; Token Rotation</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Refresh tokens are stored exclusively as SHA-256 hashes and rotated upon each refresh. Token replay attempts
            trigger automatic revocation of the entire token family. All authentication mutations and access denials are
            appended to immutable audit logs with credential redaction.
          </p>
        </div>
      </div>
    </div>
  );
};
