/**
 * Суперадмин в этом приложении — ADMIN с флагом admin.isSuperAdmin.
 * После refresh/setTokens в auth.user часто остаются только id и role,
 * поэтому проверяем все известные места, где флаг может лежать.
 */
export function isSuperAdminUser(user) {
  if (!user || typeof user !== 'object') return false;

  const role = String(user.role || '').toUpperCase();
  if (role === 'SUPER_ADMIN') return true;

  return (
    role === 'ADMIN' &&
    Boolean(user.admin?.isSuperAdmin ?? user.profile?.isSuperAdmin ?? user.isSuperAdmin)
  );
}

export function resolveIsSuperAdmin(...sources) {
  return sources.some((source) => isSuperAdminUser(source) || isSuperAdminUser(source?.user));
}
