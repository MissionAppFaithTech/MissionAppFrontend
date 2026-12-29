import type { E2eSessionRole } from './session';

export type SiteRoute = {
  name: string;
  path: string;
  /** Who is signed in; `null` scans the page as a visitor. */
  session: E2eSessionRole | null;
};

/** Every route of the app, each with the role that can open it (see `src/lib/auth/rbac.ts`). */
export const ROUTES: SiteRoute[] = [
  { name: 'Landing Page', path: '/', session: null },
  {
    name: 'Bring the Mission App to your church',
    path: '/bring-mission-app-to-your-church',
    session: null,
  },
  { name: 'Church Guide (Para Igrejas)', path: '/missionary-council', session: null },
  { name: 'Explore', path: '/explore', session: null },
  {
    name: 'Campaign page',
    path: '/campaign/campanha-educacao-esperanca',
    session: null,
  },
  { name: 'Public missionary profile (visitor)', path: '/user/samuel_missionary', session: null },
  {
    name: 'Public missionary profile (supporter)',
    path: '/user/samuel_missionary',
    session: 'SUPPORTER',
  },
  { name: 'Login Page', path: '/login', session: null },
  { name: 'Forgot Password Page', path: '/forgot-password', session: null },
  { name: 'Reset Password Page', path: '/reset-password?token=e2e-reset-token', session: null },
  { name: 'Role Selection Page', path: '/select-role', session: null },
  { name: 'Supporters Registration Page', path: '/register/supporters', session: null },
  { name: 'Missionaries Registration Page', path: '/register/missionaries', session: null },
  { name: 'Missionary Profile (Sobre)', path: '/profile/about', session: 'MISSIONARY' },
  {
    name: 'Missionary Profile (Edit header)',
    path: '/profile/edit-profile',
    session: 'MISSIONARY',
  },
  {
    name: 'Missionary Profile (Edit Sobre)',
    path: '/profile/about/edit',
    session: 'MISSIONARY',
  },
  { name: 'Missionary Profile (Postagens)', path: '/profile/posts', session: 'MISSIONARY' },
  { name: 'Missionary Profile (Campanha)', path: '/profile/campaign', session: 'MISSIONARY' },
  {
    name: 'Missionary Profile (Projetos de Impacto)',
    path: '/profile/impact-projects',
    session: 'MISSIONARY',
  },
  {
    name: 'Missionary Profile (Projeto de Impacto - criar/editar)',
    path: '/profile/impact-projects/edit',
    session: 'MISSIONARY',
  },
  {
    name: 'Missionary Profile (Financial Settings)',
    path: '/profile/financial-settings',
    session: 'MISSIONARY',
  },
  { name: 'Account Settings (missionary)', path: '/profile/settings', session: 'MISSIONARY' },
  {
    name: 'Supporter Profile (Following)',
    path: '/profile/supporter/missionaries',
    session: 'SUPPORTER',
  },
  {
    name: 'Supporter Profile (Saved Posts)',
    path: '/profile/supporter/saved-posts',
    session: 'SUPPORTER',
  },
  {
    name: 'Supporter Profile (Edit profile)',
    path: '/profile/supporter/edit-profile',
    session: 'SUPPORTER',
  },
  {
    name: 'Supporter Profile (Account settings)',
    path: '/profile/supporter/settings',
    session: 'SUPPORTER',
  },
  { name: 'Admin (registrations)', path: '/admin', session: 'ADMIN' },
  { name: 'Admin (registration review)', path: '/admin/missionaries/1', session: 'ADMIN' },
];
