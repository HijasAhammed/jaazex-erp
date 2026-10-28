import React from 'react';
import { act, create } from 'react-test-renderer';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
  isLoading: false,
  isAuthenticated: false,
  user: null as { role: string } | null,
}));

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => session,
}));
vi.mock('../src/services/api', () => ({
  signInPath: () => '/login',
}));

import { ProtectedRoute } from '../src/components/ProtectedRoute';
import { SuperAdminRoute } from '../src/components/SuperAdminRoute';

function routeMarkup(initialPath: string): string {
  let tree: ReturnType<typeof create> | undefined;
  act(() => {
    tree = create(
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<p>Login route shown</p>} />
          <Route path="/dashboard" element={
            <ProtectedRoute><p>ERP dashboard shown</p></ProtectedRoute>
          } />
          <Route path="/super-admin" element={<SuperAdminRoute />}>
            <Route index element={<p>Platform control center shown</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
  });
  const markup = JSON.stringify(tree!.toJSON());
  act(() => tree!.unmount());
  return markup;
}

describe('React Router 7 authentication and role guard smoke', () => {
  beforeEach(() => {
    session.isLoading = false;
    session.isAuthenticated = false;
    session.user = null;
  });

  it('redirects signed-out ERP visitors to login', () => {
    expect(routeMarkup('/dashboard')).toContain('Login route shown');
  });

  it('redirects signed-out platform visitors to login', () => {
    expect(routeMarkup('/super-admin')).toContain('Login route shown');
  });

  it('prevents company admins from entering super-admin routes', () => {
    session.isAuthenticated = true;
    session.user = { role: 'COMPANY_ADMIN' };
    const markup = routeMarkup('/super-admin');
    expect(markup).toContain('Access Denied: Super Admin Required');
    expect(markup).not.toContain('Platform control center shown');
    expect(markup).toContain('/dashboard');
    expect(markup).not.toContain('/workspace/dashboard');
  });

  it('permits signed-in company users to open their dashboard', () => {
    session.isAuthenticated = true;
    session.user = { role: 'COMPANY_ADMIN' };
    expect(routeMarkup('/dashboard')).toContain('ERP dashboard shown');
  });

  it('permits only platform super admins to reach the control center', () => {
    session.isAuthenticated = true;
    session.user = { role: 'SUPER_ADMIN' };
    expect(routeMarkup('/super-admin')).toContain('Platform control center shown');
  });

  it('does not show protected data while session verification is pending', () => {
    session.isLoading = true;
    expect(routeMarkup('/dashboard')).toContain('Verifying Jaazex ERP session');
    expect(routeMarkup('/dashboard')).not.toContain('ERP dashboard shown');
  });
});
