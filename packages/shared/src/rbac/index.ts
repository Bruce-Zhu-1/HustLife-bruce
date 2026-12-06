export type UserRole = 'student' | 'club_lead' | 'advisor' | 'admin';

export type Permission =
  | 'dashboard:read'
  | 'dashboard:customize'
  | 'academic:read'
  | 'academic:enroll'
  | 'academic:review'
  | 'booking:read'
  | 'booking:create'
  | 'booking:checkin'
  | 'life:read'
  | 'map:read'
  | 'treehole:read'
  | 'treehole:post'
  | 'treehole:moderate'
  | 'peereval:create'
  | 'peereval:submit'
  | 'market:read'
  | 'market:trade'
  | 'clubs:read'
  | 'clubs:apply'
  | 'clubs:review_applications'
  | 'clubs:create_event'
  | 'admin:metrics'
  | 'admin:users';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  student: [
    'dashboard:read',
    'dashboard:customize',
    'academic:read',
    'academic:enroll',
    'academic:review',
    'booking:read',
    'booking:create',
    'booking:checkin',
    'life:read',
    'map:read',
    'treehole:read',
    'treehole:post',
    'peereval:create',
    'peereval:submit',
    'market:read',
    'market:trade',
    'clubs:read',
    'clubs:apply',
  ],
  club_lead: [
    'dashboard:read',
    'dashboard:customize',
    'academic:read',
    'academic:enroll',
    'academic:review',
    'booking:read',
    'booking:create',
    'booking:checkin',
    'life:read',
    'map:read',
    'treehole:read',
    'treehole:post',
    'peereval:create',
    'peereval:submit',
    'market:read',
    'market:trade',
    'clubs:read',
    'clubs:apply',
    'clubs:review_applications',
    'clubs:create_event',
  ],
  advisor: [
    'dashboard:read',
    'dashboard:customize',
    'academic:read',
    'booking:read',
    'booking:create',
    'booking:checkin',
    'life:read',
    'map:read',
    'treehole:read',
    'treehole:moderate',
    'peereval:create',
    'market:read',
    'clubs:read',
    'clubs:review_applications',
    'clubs:create_event',
    'admin:metrics',
  ],
  admin: [
    'dashboard:read',
    'dashboard:customize',
    'academic:read',
    'academic:enroll',
    'academic:review',
    'booking:read',
    'booking:create',
    'booking:checkin',
    'life:read',
    'map:read',
    'treehole:read',
    'treehole:post',
    'treehole:moderate',
    'peereval:create',
    'peereval:submit',
    'market:read',
    'market:trade',
    'clubs:read',
    'clubs:apply',
    'clubs:review_applications',
    'clubs:create_event',
    'admin:metrics',
    'admin:users',
  ],
};

export const ROLE_LABELS: Record<UserRole, string> = {
  student: '在校学生',
  club_lead: '社团负责人',
  advisor: '院系辅导员',
  admin: '系统管理员',
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
