export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS' | 'QUERY';

export type BodyType = 'none' | 'json' | 'raw' | 'form-data' | 'x-www-form-urlencoded' | 'graphql';

export type AuthType = 'inherit' | 'none' | 'bearer' | 'basic' | 'apikey' | 'oauth2' | 'custom';

export interface KeyValueItem {
  id: string;
  key: string;
  value: string;
  isEnabled: boolean;
  description?: string;
}

export interface FormDataItem extends KeyValueItem {
  type: 'text' | 'file';
  fileName?: string;
  fileBase64?: string;
  mimeType?: string;
}

export interface BearerAuthConfig {
  token: string;
}

export interface BasicAuthConfig {
  username: string;
  password: string;
}

export interface ApiKeyAuthConfig {
  key: string;
  value: string;
  addTo: 'header' | 'query';
}

export interface OAuth2AuthConfig {
  grantType: 'client_credentials' | 'authorization_code';
  tokenUrl: string;
  authUrl?: string;
  clientId: string;
  clientSecret: string;
  scope?: string;
  accessToken?: string;
}

export interface CustomHeaderAuthConfig {
  headerName: string;
  headerValue: string;
}

export interface AuthConfig {
  type: AuthType;
  bearer?: BearerAuthConfig;
  basic?: BasicAuthConfig;
  apiKey?: ApiKeyAuthConfig;
  oauth2?: OAuth2AuthConfig;
  custom?: CustomHeaderAuthConfig;
}

export interface RequestSettings {
  timeoutMs: number;
  followRedirects: boolean;
  maxRedirects: number;
  verifySsl: boolean;
}

export interface GraphQLBody {
  query: string;
  variables?: string;
}

export interface ApiRequestData {
  id?: string;
  collectionId?: string;
  folderId?: string | null;
  name: string;
  method: HttpMethod;
  url: string;
  queryParams: KeyValueItem[];
  headers: KeyValueItem[];
  pathVars?: KeyValueItem[];
  auth: AuthConfig;
  bodyType: BodyType;
  bodyContent?: string;
  bodyFormData?: FormDataItem[];
  bodyUrlEncoded?: KeyValueItem[];
  bodyGraphQL?: GraphQLBody;
  preScript?: string;
  postScript?: string;
  settings?: Partial<RequestSettings>;
}

export interface TimingBreakdown {
  dns?: number;
  tcp?: number;
  tls?: number;
  ttfb?: number;
  download?: number;
  total: number;
}

export interface CookieItem {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: string;
  httpOnly?: boolean;
  secure?: boolean;
}

export interface ApiResponseData {
  status: number;
  statusText: string;
  headers: Record<string, string | string[]>;
  cookies: CookieItem[];
  body: string;
  size: number;
  time: number;
  timings?: TimingBreakdown;
  contentType?: string;
  error?: string;
}

export interface EnvironmentVariable {
  id: string;
  key: string;
  value: string;
  isSecret: boolean;
  isEnabled: boolean;
}

export interface DatabaseConnectionConfig {
  type: 'postgres' | 'mysql';
  host: string;
  port?: string | number;
  database: string;
  username: string;
  password?: string;
  ssl?: boolean;
}

export interface Environment {
  id: string;
  workspaceId: string;
  name: string;
  variables: EnvironmentVariable[];
  dbConnection?: DatabaseConnectionConfig;
  createdAt?: string;
  updatedAt?: string;
}

export interface Folder {
  id: string;
  collectionId: string;
  parentId?: string | null;
  name: string;
  description?: string;
  sortOrder: number;
  requests: ApiRequestData[];
  children?: Folder[];
}

export interface CollectionVariable {
  id: string;
  key: string;
  value: string;
  currentValue?: string;
  isSecret?: boolean;
  isEnabled?: boolean;
  description?: string;
}

export interface Collection {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  auth?: AuthConfig;
  variables?: Record<string, string>;
  collectionVariables?: CollectionVariable[];
  preScript?: string;
  postScript?: string;
  sortOrder: number;
  folders: Folder[];
  requests: ApiRequestData[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  isDefault?: boolean;
  /** Workspace this one was created under (sub admin team workspaces) */
  parentId?: string;
  /** Sub admin who created and owns this workspace */
  ownerId?: string;
}

export type FlowNodeType = 'start' | 'request' | 'extract' | 'delay' | 'condition' | 'output';

export interface FlowNode {
  id: string;
  type: FlowNodeType;
  title: string;
  config: {
    // start node
    initialVars?: Array<{ key: string; value: string }>;
    // request node
    method?: HttpMethod;
    url?: string;
    headers?: KeyValueItem[];
    bodyType?: BodyType;
    bodyContent?: string;
    collectionRequestId?: string;
    // extract node
    extractVarName?: string;
    extractPath?: string; // e.g. "token", "data.user.id", "status"
    // delay node
    delayMs?: number;
    // condition node
    conditionField?: string; // e.g. "response.status" or "token"
    conditionOperator?: '==' | '!=' | '>' | '<' | 'contains';
    conditionValue?: string;
    // output/log node
    logMessage?: string;
  };
}

export interface Flow {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  nodes: FlowNode[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FlowStepLog {
  nodeId: string;
  nodeTitle: string;
  type: FlowNodeType;
  status: 'pending' | 'running' | 'success' | 'failed' | 'skipped';
  durationMs?: number;
  httpStatus?: number;
  message?: string;
  data?: any;
}

export interface FlowExecutionReport {
  flowId: string;
  status: 'idle' | 'running' | 'success' | 'failed';
  currentStepIndex: number;
  totalSteps: number;
  startTime?: string;
  endTime?: string;
  durationMs?: number;
  variables: Record<string, any>;
  logs: FlowStepLog[];
}

// User & Authentication Types (Admin-managed, Login-only)
export type UserRole = 'admin' | 'sub_admin' | 'editor' | 'viewer';

export interface UserPermissions {
  /** Create collections, folders, requests, environments, flows */
  canAdd: boolean;
  /** Modify existing items */
  canEdit: boolean;
  /** Remove items */
  canDelete: boolean;
  /** Create and manage user accounts (sub admins: only inside their own workspaces) */
  canAddUsers: boolean;
  /** Delete user accounts (sub admins: only users they added) */
  canDeleteUsers: boolean;
  /** Create workspaces (sub admins: as a child of one of their workspaces) */
  canCreateWorkspaces: boolean;
}

export type PermissionKey = keyof UserPermissions;

export const ITEM_PERMISSION_KEYS: PermissionKey[] = ['canAdd', 'canEdit', 'canDelete'];
export const MANAGEMENT_PERMISSION_KEYS: PermissionKey[] = ['canAddUsers', 'canDeleteUsers', 'canCreateWorkspaces'];

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  category: 'items' | 'management';
}

/** Catalog of every permission. Mirrored into the `permissions` table. */
export const PERMISSION_CATALOG: PermissionDefinition[] = [
  { key: 'canAdd', label: 'Add', description: 'Create collections, requests, environments and flows', category: 'items' },
  { key: 'canEdit', label: 'Edit', description: 'Modify existing items', category: 'items' },
  { key: 'canDelete', label: 'Delete', description: 'Remove items', category: 'items' },
  { key: 'canAddUsers', label: 'Add Users', description: 'Create and manage users in own workspaces', category: 'management' },
  { key: 'canDeleteUsers', label: 'Delete Users', description: 'Delete users they added', category: 'management' },
  { key: 'canCreateWorkspaces', label: 'Add Workspaces', description: 'Create workspaces for their team', category: 'management' },
];

export interface RoleDefinition {
  id: UserRole | string;
  name: string;
  description: string;
  isSystem: boolean;
  /** Permission keys granted by default to users holding this role */
  permissions: PermissionKey[];
}

/** Built-in roles. Mirrored into the `roles` and `role_permissions` tables. */
export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'admin',
    name: 'Admin',
    description: 'Full access to every workspace, user and setting',
    isSystem: true,
    permissions: ['canAdd', 'canEdit', 'canDelete', 'canAddUsers', 'canDeleteUsers', 'canCreateWorkspaces'],
  },
  {
    id: 'sub_admin',
    name: 'Sub Admin',
    description: 'Manages their own workspaces and the users they add to them',
    isSystem: true,
    permissions: ['canAdd', 'canEdit', 'canDelete', 'canAddUsers', 'canDeleteUsers', 'canCreateWorkspaces'],
  },
  {
    id: 'editor',
    name: 'Editor',
    description: 'Sends requests and edits collections in linked workspaces',
    isSystem: true,
    permissions: ['canAdd', 'canEdit', 'canDelete'],
  },
  {
    id: 'viewer',
    name: 'Viewer',
    description: 'Read-only access in linked workspaces',
    isSystem: true,
    permissions: [],
  },
];

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  workspaceIds?: string[];
  permissions?: UserPermissions;
  /** Id of the admin / sub admin who created this account */
  createdBy?: string;
  /** Sub admins: the most users they may add. Empty means no limit. */
  teamLimit?: number;
}

export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';

/** A request for a sub admin account, submitted from the sign-in screen. */
export interface AccessRequest {
  id: string;
  email: string;
  workspaceName: string;
  teamCount: number;
  status: AccessRequestStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

/** A sub admin asking an administrator for a larger team limit. */
export interface TeamLimitRequest {
  id: string;
  userId: string;
  /** Filled in by the server when listing */
  userEmail?: string;
  userName?: string;
  /** The limit the sub admin had when asking */
  currentLimit?: number;
  requestedLimit: number;
  note?: string;
  status: AccessRequestStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.map((p) => p.key);

function allPermissions(value: boolean): UserPermissions {
  const out = {} as UserPermissions;
  for (const key of ALL_PERMISSION_KEYS) out[key] = value;
  return out;
}

/** Default permissions a role grants, from the given role table or the built-in roles. */
export function getRoleDefaultPermissions(role?: string, roles: RoleDefinition[] = DEFAULT_ROLES): UserPermissions {
  const def =
    roles.find((r) => r.id === role) ||
    DEFAULT_ROLES.find((r) => r.id === role) ||
    DEFAULT_ROLES.find((r) => r.id === 'editor')!;
  const out = allPermissions(false);
  for (const key of def.permissions) {
    if (key in out) out[key] = true;
  }
  return out;
}

/**
 * Effective permissions for a user: the role's defaults with the user's own
 * overrides on top. Admins always hold everything. Management permissions
 * (users / workspaces) can only be held by admins and sub admins.
 */
export function resolveUserPermissions(
  user?: { role?: UserRole | string; permissions?: Partial<UserPermissions> } | null,
  roles: RoleDefinition[] = DEFAULT_ROLES
): UserPermissions {
  if (!user) {
    return allPermissions(true);
  }
  if (user.role === 'admin') {
    return allPermissions(true);
  }
  const base = getRoleDefaultPermissions(user.role, roles);
  const out = { ...base };
  for (const key of ALL_PERMISSION_KEYS) {
    const override = user.permissions?.[key];
    if (override !== undefined) out[key] = Boolean(override);
  }
  if (user.role !== 'sub_admin') {
    for (const key of MANAGEMENT_PERMISSION_KEYS) out[key] = false;
  }
  return out;
}

/** True for roles that may open user management at all. */
export function canManageUsers(user?: { role?: UserRole | string; permissions?: Partial<UserPermissions> } | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'sub_admin') return false;
  const perms = resolveUserPermissions(user);
  return perms.canAddUsers || perms.canDeleteUsers;
}

export interface AuthSession {
  user: User;
  token: string;
}



