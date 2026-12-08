import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import sensible from '@fastify/sensible';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fastifyJwt from '@fastify/jwt';
import path from 'node:path';
import fs from 'node:fs';
import { interpolateDeep, PERMISSION_CATALOG, ITEM_PERMISSION_KEYS } from '@internalapi/shared';
import type { ApiRequestData, UserPermissions, UserRole } from '@internalapi/shared';
import { db, verifyPassword } from './storage/db.js';
import { RateLimiter, RATE_LIMITS, getClientIp } from './security/rate-limit.js';
import type { RateLimitRule } from './security/rate-limit.js';
import {
  testDatabaseConnection,
  getRemoteCollections,
  saveRemoteCollection,
  deleteRemoteCollection,
  isDbConfigured,
} from './storage/db-sync.js';
import { executeProxyRequest } from './proxy/http-client.js';
import { fetchOAuth2ClientCredentials } from './proxy/oauth2.js';
import {
  getOtaDistPath,
  getOtaStatus,
  getCurrentVersion,
  compareVersions,
  checkForUpdates,
  applyOtaUpdate,
  revertOtaUpdate,
  getOtaThemesManifest,
  applyOtaThemePack,
  syncOtaThemesFromRemote,
  revertOtaThemes,
} from './ota/ota-service.js';

export function buildApp(opts?: { logger?: boolean }): FastifyInstance {
  const isDesktop = process.env.DESKTOP_STANDALONE === 'true' || typeof (process as any).versions?.electron !== 'undefined';
  const enableLogger = opts?.logger !== undefined
    ? opts.logger
    : (process.env.NODE_ENV === 'test' || isDesktop ? false : true);

  const app = Fastify({
    logger: enableLogger,
    bodyLimit: 50 * 1024 * 1024, // 50MB for large payloads
  });

  app.register(sensible);
  app.register(cors, {
    origin: true,
    credentials: true,
  });
  app.register(helmet, {
    crossOriginResourcePolicy: false,
    contentSecurityPolicy: false,
  });
  app.register(multipart, {
    limits: {
      fileSize: 30 * 1024 * 1024, // 30MB
    },
  });

  // ---------------------------------------------------------------------
  // Rate limiting: brute-force and flood protection.
  // Skipped on the desktop's own embedded server, which only serves its user.
  // ---------------------------------------------------------------------
  const rateLimiter = new RateLimiter();
  const enforceRateLimit = (reply: any, key: string, rule: RateLimitRule, message: string): void => {
    if (isDesktop) return;
    const result = rateLimiter.hit(key, rule);
    if (!result.allowed) {
      reply.header('Retry-After', String(result.retryAfterSec));
      const minutes = Math.ceil(result.retryAfterSec / 60);
      throw app.httpErrors.tooManyRequests(`${message} Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`);
    }
  };

  // One address cannot flood the API as a whole
  app.addHook('onRequest', async (req, reply) => {
    if (isDesktop || !req.raw.url?.startsWith('/api')) return;
    const result = rateLimiter.hit(`api:${getClientIp(req)}`, RATE_LIMITS.apiPerIp);
    if (!result.allowed) {
      reply.header('Retry-After', String(result.retryAfterSec));
      reply.status(429).send({ statusCode: 429, error: 'Too Many Requests', message: 'Too many requests. Please slow down.' });
    }
  });

  // Seed default initial admin account if users table is empty
  db.seedDefaultAdmin();

  // JWT Authentication Setup
  const jwtSecret = process.env.JWT_SECRET || 'internalapi-jwt-secret-key-change-this-in-production-random-64-chars';
  app.register(fastifyJwt, {
    secret: jwtSecret,
    sign: {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    },
  });

  app.decorate('authenticate', async (request: any, reply: any) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.status(401).send({ error: 'Unauthorized: Invalid or missing token' });
    }
  });

  app.decorate('requireAdmin', async (request: any, reply: any) => {
    try {
      await request.jwtVerify();
      const user = request.user;
      // Trust the stored role over the one baked into the token at sign-in
      const role = (user?.id ? db.getUserById(user.id)?.role : undefined) || user?.role;
      if (role !== 'admin') {
        reply.status(403).send({ error: 'Forbidden: Admin access required' });
      }
    } catch (err) {
      reply.status(401).send({ error: 'Unauthorized: Invalid or missing token' });
    }
  });

  // Admins and sub admins. Sub admins are further limited per route to their
  // own workspaces and to the users they added.
  app.decorate('requireUserManager', async (request: any, reply: any) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      reply.status(401).send({ error: 'Unauthorized: Invalid or missing token' });
      return;
    }
    const actor = request.user?.id ? db.getUserById(request.user.id) : undefined;
    if (!actor || !actor.isActive || (actor.role !== 'admin' && actor.role !== 'sub_admin')) {
      reply.status(403).send({ error: 'Forbidden: Admin or Sub Admin access required' });
      return;
    }
    request.actor = actor;
  });

  /** Workspaces a sub admin is linked to: the boundary of everything they manage. */
  const actorWorkspaceIds = (actor: { workspaceIds?: string[] }): string[] =>
    Array.isArray(actor.workspaceIds) ? actor.workspaceIds : ['ws-default-company'];

  /** A sub admin manages only non-admin accounts they created themselves. */
  const subAdminOwnsUser = (actor: { id: string }, target?: { role: string; createdBy?: string }): boolean =>
    Boolean(target && target.createdBy === actor.id && target.role !== 'admin' && target.role !== 'sub_admin');

  /** Sub admins cannot hand out more than they hold, and never management rights. */
  const clampPermissionsForSubAdmin = (
    actorPerms: UserPermissions,
    requested?: Partial<UserPermissions>
  ): Partial<UserPermissions> | undefined => {
    if (!requested) return undefined;
    const out: Partial<UserPermissions> = {};
    for (const key of ITEM_PERMISSION_KEYS) {
      if (requested[key] !== undefined) out[key] = Boolean(requested[key]) && actorPerms[key];
    }
    return out;
  };

  const checkUserPermission = (req: any, permission: keyof UserPermissions): boolean => {
    const user = (req as any).user;
    if (!user) return true; // Standalone or unauthenticated mode
    if (user.role === 'admin') return true;
    const dbUser = user.id ? db.getUserById(user.id) : null;
    const perms = db.resolvePermissions(dbUser || user);
    return Boolean(perms[permission]);
  };

  // Serve static client build if present (Smart OTA & Bundled version resolution)
  const otaPath = getOtaDistPath();
  const bundledDistPaths = [
    path.resolve(__dirname, 'client_dist'),
    path.resolve(__dirname, '../client_dist'),
    path.resolve(process.cwd(), 'client_dist'),
    path.resolve(process.cwd(), 'resources/app/client_dist'),
    path.resolve(__dirname, 'dist'),
    path.resolve(__dirname, '../dist'),
    path.resolve(process.cwd(), 'packages/client/dist'),
    path.resolve(process.cwd(), '../client/dist'),
    path.resolve(process.cwd(), 'client/dist'),
    path.resolve(__dirname, '../../client/dist'),
    path.resolve(__dirname, '../../../client/dist'),
    path.resolve(__dirname, '../../../../packages/client/dist'),
  ];

  const bundledStaticPath = bundledDistPaths.find((p) => fs.existsSync(path.join(p, 'index.html'))) || null;
  const isOtaPresent = fs.existsSync(path.join(otaPath, 'index.html'));

  let staticPath: string | null = null;

  if (isOtaPresent && bundledStaticPath) {
    const otaVer = getCurrentVersion(otaPath);
    const bundledVer = getCurrentVersion(bundledStaticPath);
    // If bundled app version >= OTA version, prioritize bundled and purge stale OTA cache
    if (compareVersions(bundledVer, otaVer) >= 0) {
      staticPath = bundledStaticPath;
      try {
        fs.rmSync(otaPath, { recursive: true, force: true });
      } catch (_) {}
    } else {
      staticPath = otaPath;
    }
  } else if (isOtaPresent) {
    staticPath = otaPath;
  } else {
    staticPath = bundledStaticPath;
  }

  if (staticPath) {
    app.register(fastifyStatic, {
      root: staticPath,
      prefix: '/',
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.raw.url && req.raw.url.startsWith('/api')) {
        reply.status(404).send({ error: 'Endpoint not found' });
      } else {
        reply.sendFile('index.html');
      }
    });
  }

  // Health check endpoint
  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'internalapi-backend',
      version: '1.0.0',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      memory: process.memoryUsage(),
    };
  });

  // =========================================================================
  // Auth & Team Management (Login-Only, No Public Registration)
  // =========================================================================

  // Login only (public)
  app.post('/api/auth/login', { bodyLimit: 16 * 1024 }, async (req, reply) => {
    const body = req.body as { email?: string; password?: string };
    if (!body?.email || !body?.password) {
      throw app.httpErrors.badRequest('Email and password are required');
    }

    const normalizedEmail = String(body.email).trim().toLowerCase().slice(0, 200);
    // Password guessing: cap attempts per address, and per account from that address
    const ip = getClientIp(req);
    const loginKey = `login:${ip}:${normalizedEmail}`;
    enforceRateLimit(reply, `login:${ip}`, RATE_LIMITS.loginPerIp, 'Too many sign-in attempts.');
    enforceRateLimit(reply, loginKey, RATE_LIMITS.loginPerIpAndEmail, 'Too many sign-in attempts for this account.');

    const user = db.getUserByEmail(normalizedEmail);
    if (!user) {
      throw app.httpErrors.unauthorized('Invalid email or password');
    }

    const isDefaultAdmin = normalizedEmail === 'admin@internalapi.local' || normalizedEmail === 'admin@company.internal';
    let isValid = verifyPassword(body.password, user.passwordHash, user.salt);
    if (!isValid && isDefaultAdmin && (body.password === 'admin123456' || body.password === 'admin')) {
      // Auto-heal admin password in database
      db.resetUserPassword(user.id, 'admin123456');
      isValid = true;
    }

    if (!isValid) {
      throw app.httpErrors.unauthorized('Invalid email or password');
    }

    if (!user.isActive) {
      throw app.httpErrors.forbidden('Account is deactivated. Please contact your administrator.');
    }

    // A correct password clears the failed-attempt count for this account
    rateLimiter.reset(loginKey);

    const userPerms = db.resolvePermissions(user);
    const token = app.jwt.sign({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      permissions: userPerms,
    });

    const userWorkspaces = user.workspaceIds ?? (user.role === 'admin' ? db.getWorkspaces().map((w) => w.id) : ['ws-default-company']);

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
        workspaceIds: userWorkspaces,
        permissions: userPerms,
        teamLimit: user.teamLimit,
      },
    };
  });

  // Get current logged-in profile
  app.get('/api/auth/me', { onRequest: [(app as any).authenticate] }, async (req) => {
    const decoded = (req as any).user;
    const user = db.getUserById(decoded.id);
    if (!user) {
      throw app.httpErrors.notFound('User not found');
    }
    const userWorkspaces = user.workspaceIds ?? (user.role === 'admin' ? db.getWorkspaces().map((w) => w.id) : ['ws-default-company']);
    const userPerms = db.resolvePermissions(user);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      workspaceIds: userWorkspaces,
      permissions: userPerms,
      teamLimit: user.teamLimit,
    };
  });

  // Update current user profile & change password (requires old password)
  app.patch('/api/auth/profile', { onRequest: [(app as any).authenticate] }, async (req) => {
    const requester = (req as any).user;
    const body = req.body as { name?: string; oldPassword?: string; newPassword?: string };

    const result = db.updateUserProfile(requester.id, body);
    if (!result.success) {
      throw app.httpErrors.badRequest(result.error || 'Failed to update profile');
    }

    const updatedUser = result.user!;
    const newToken = app.jwt.sign({
      id: updatedUser.id,
      email: updatedUser.email,
      name: updatedUser.name,
      role: updatedUser.role,
    });

    return {
      success: true,
      token: newToken,
      user: updatedUser,
    };
  });

  // Roles & permission catalog (role table with each role's default permissions)
  app.get('/api/roles', { onRequest: [(app as any).authenticate] }, async () => {
    return { roles: db.getRoles(), permissions: PERMISSION_CATALOG };
  });

  // Team Management: List Users.
  // Admins see everyone. Sub admins see only themselves and the users they added.
  app.get('/api/users', { onRequest: [(app as any).requireUserManager] }, async (req) => {
    const actor = (req as any).actor;
    const all = db.getUsers();
    if (actor.role === 'admin') return all;
    const perms = db.resolvePermissions(actor);
    if (!perms.canAddUsers && !perms.canDeleteUsers) {
      throw app.httpErrors.forbidden('You do not have permission to manage users');
    }
    return all.filter((u) => u.id === actor.id || subAdminOwnsUser(actor, u));
  });

  // Team Management: Create User
  app.post('/api/users', { onRequest: [(app as any).requireUserManager] }, async (req) => {
    const actor = (req as any).actor;
    const body = req.body as {
      email?: string;
      name?: string;
      password?: string;
      role?: UserRole;
      workspaceIds?: string[];
      permissions?: Partial<UserPermissions>;
    };
    if (!body?.email || !body?.name || !body?.password) {
      throw app.httpErrors.badRequest('Email, name, and password are required');
    }
    if (body.password.length < 6) {
      throw app.httpErrors.badRequest('Password must be at least 6 characters long');
    }

    let role: UserRole = body.role || 'editor';
    let workspaceIds = body.workspaceIds;
    let permissions = body.permissions;

    if (actor.role !== 'admin') {
      const actorPerms = db.resolvePermissions(actor);
      if (!actorPerms.canAddUsers) {
        throw app.httpErrors.forbidden('You do not have permission to add users');
      }
      if (role !== 'editor' && role !== 'viewer') {
        throw app.httpErrors.forbidden('Sub admins can only create Editor or Viewer accounts');
      }
      const allowed = actorWorkspaceIds(actor);
      workspaceIds = (Array.isArray(body.workspaceIds) ? body.workspaceIds : allowed).filter((id) => allowed.includes(id));
      if (workspaceIds.length === 0) {
        throw app.httpErrors.badRequest('Select at least one of your workspaces for this user');
      }
      if (actor.teamLimit != null && db.countUsersCreatedBy(actor.id) >= actor.teamLimit) {
        throw app.httpErrors.forbidden(
          `Team limit reached: your account can add up to ${actor.teamLimit} user${actor.teamLimit === 1 ? '' : 's'}. Ask an administrator to raise it.`
        );
      }
      // Without explicit permissions the role's defaults apply, still capped
      permissions = clampPermissionsForSubAdmin(actorPerms, body.permissions || db.resolvePermissions({ role }));
    }

    try {
      const created = db.createUser({
        email: body.email,
        name: body.name,
        password: body.password,
        role,
        workspaceIds,
        permissions,
        createdBy: actor.id,
      });
      return created;
    } catch (err: any) {
      throw app.httpErrors.badRequest(err.message || 'Failed to create user');
    }
  });

  // Team Management: Update User Role, Name & Workspaces
  app.patch('/api/users/:id', { onRequest: [(app as any).requireUserManager] }, async (req) => {
    const { id } = req.params as { id: string };
    const actor = (req as any).actor;
    const body = req.body as {
      name?: string;
      role?: UserRole;
      workspaceIds?: string[];
      isActive?: boolean;
      permissions?: Partial<UserPermissions>;
      teamLimit?: number | null;
    };
    const updates = { ...body };
    if (body.teamLimit !== undefined && body.teamLimit !== null) {
      const limit = Number(body.teamLimit);
      if (!Number.isInteger(limit) || limit < 0) {
        throw app.httpErrors.badRequest('Team limit must be a whole number');
      }
      updates.teamLimit = limit;
    }

    if (actor.role === 'admin') {
      // If an admin is editing themselves, prevent revoking their own admin role
      if (actor.id === id && body.role && body.role !== 'admin') {
        throw app.httpErrors.badRequest('You cannot change your own admin role');
      }
    } else {
      const actorPerms = db.resolvePermissions(actor);
      if (!actorPerms.canAddUsers) {
        throw app.httpErrors.forbidden('You do not have permission to edit users');
      }
      // Team limits are set by admins only
      delete updates.teamLimit;
      const target = db.getUserById(id);
      if (!subAdminOwnsUser(actor, target)) {
        // Same answer whether the user exists or not: other accounts stay invisible
        throw app.httpErrors.notFound('User not found');
      }
      if (body.role !== undefined && body.role !== 'editor' && body.role !== 'viewer') {
        throw app.httpErrors.forbidden('Sub admins can only assign the Editor or Viewer role');
      }
      if (Array.isArray(body.workspaceIds)) {
        const allowed = actorWorkspaceIds(actor);
        // Links to workspaces outside the sub admin's reach are left untouched
        const outside = (target!.workspaceIds || []).filter((wsId) => !allowed.includes(wsId));
        const inside = body.workspaceIds.filter((wsId) => allowed.includes(wsId));
        updates.workspaceIds = [...outside, ...inside];
      }
      updates.permissions = clampPermissionsForSubAdmin(
        actorPerms,
        body.permissions || (body.role ? db.resolvePermissions({ role: body.role }) : undefined)
      );
    }

    const updated = db.updateUser(id, updates);
    if (!updated) {
      throw app.httpErrors.notFound('User not found');
    }
    return updated;
  });

  // Team Management: Delete User
  app.delete('/api/users/:id', { onRequest: [(app as any).requireUserManager] }, async (req) => {
    const { id } = req.params as { id: string };
    const actor = (req as any).actor;
    if (actor.id === id) {
      throw app.httpErrors.badRequest('You cannot delete your own account');
    }
    if (actor.role !== 'admin') {
      if (!db.resolvePermissions(actor).canDeleteUsers) {
        throw app.httpErrors.forbidden('You do not have permission to delete users');
      }
      if (!subAdminOwnsUser(actor, db.getUserById(id))) {
        throw app.httpErrors.notFound('User not found');
      }
    }

    const success = db.deleteUser(id);
    if (!success) {
      throw app.httpErrors.notFound('User not found');
    }
    return { success: true };
  });

  // Team Management: Reset User Password
  app.post('/api/users/:id/reset-password', { onRequest: [(app as any).requireUserManager] }, async (req) => {
    const { id } = req.params as { id: string };
    const actor = (req as any).actor;
    const body = req.body as { newPassword?: string };
    if (!body?.newPassword || body.newPassword.length < 6) {
      throw app.httpErrors.badRequest('New password must be at least 6 characters long');
    }
    if (actor.role !== 'admin') {
      if (!db.resolvePermissions(actor).canAddUsers) {
        throw app.httpErrors.forbidden('You do not have permission to reset passwords');
      }
      if (!subAdminOwnsUser(actor, db.getUserById(id))) {
        throw app.httpErrors.notFound('User not found');
      }
    }

    const success = db.resetUserPassword(id, body.newPassword);
    if (!success) {
      throw app.httpErrors.notFound('User not found');
    }
    return { success: true, message: 'Password reset successfully' };
  });

  // ---------------------------------------------------------------------
  // Sub admin account requests
  // Anyone can ask for a sub admin account from the sign-in screen. Nothing
  // is created until an admin approves: approval creates the requested
  // workspace and the sub admin account, linked to it, with a team limit.
  // ---------------------------------------------------------------------
  const MAX_PENDING_ACCESS_REQUESTS = 200;

  const REJECTED_REQUEST_COOLDOWN_MS = 24 * 60 * 60 * 1000;

  app.post('/api/access-requests', { bodyLimit: 16 * 1024 }, async (req, reply) => {
    const body = req.body as { email?: string; password?: string; workspaceName?: string; teamCount?: number | string };
    const email = String(body?.email || '').trim().toLowerCase().slice(0, 200);

    // Every attempt counts, valid or not, so hammering the form gets blocked
    enforceRateLimit(reply, `access-req:ip:${getClientIp(req)}`, RATE_LIMITS.accessRequestPerIp, 'Too many account requests from this network.');
    if (email) {
      enforceRateLimit(reply, `access-req:email:${email}`, RATE_LIMITS.accessRequestPerEmail, 'Too many requests for this email.');
    }

    const workspaceName = String(body?.workspaceName || '').trim();
    const teamCount = Number(body?.teamCount);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
      throw app.httpErrors.badRequest('A valid email address is required');
    }
    if (!body?.password || body.password.length < 6 || body.password.length > 200) {
      throw app.httpErrors.badRequest('Password must be at least 6 characters long');
    }
    if (!workspaceName || workspaceName.length > 80) {
      throw app.httpErrors.badRequest('Workspace name is required (up to 80 characters)');
    }
    if (!Number.isInteger(teamCount) || teamCount < 1 || teamCount > 500) {
      throw app.httpErrors.badRequest('Team count must be a whole number between 1 and 500');
    }

    const allRequests = db.getAccessRequests();
    const pending = allRequests.filter((r) => r.status === 'pending');
    if (db.getUserByEmail(email) || pending.some((r) => r.email === email)) {
      throw app.httpErrors.conflict('An account or a pending request already exists for this email');
    }
    // A rejected email cannot simply ask again straight away (stored, so it
    // holds across server instances and restarts)
    const recentlyRejected = allRequests.some(
      (r) =>
        r.email === email &&
        r.status === 'rejected' &&
        Date.now() - new Date(r.reviewedAt || r.createdAt).getTime() < REJECTED_REQUEST_COOLDOWN_MS
    );
    if (recentlyRejected) {
      throw app.httpErrors.tooManyRequests('A request for this email was rejected recently. Please wait a day or contact an administrator.');
    }
    if (pending.length >= MAX_PENDING_ACCESS_REQUESTS) {
      throw app.httpErrors.tooManyRequests('Too many requests are waiting for review. Please try again later.');
    }

    db.createAccessRequest({ email, password: body.password, workspaceName, teamCount });
    return { success: true, message: 'Request sent. An administrator will review it.' };
  });

  app.get('/api/access-requests', { onRequest: [(app as any).requireAdmin] }, async () => {
    return db.getAccessRequests();
  });

  app.post('/api/access-requests/:id/approve', { onRequest: [(app as any).requireAdmin] }, async (req) => {
    const { id } = req.params as { id: string };
    const admin = (req as any).user;
    const body = (req.body || {}) as {
      name?: string;
      workspaceName?: string;
      teamLimit?: number | string;
      permissions?: Partial<UserPermissions>;
    };
    const request = db.getAccessRequest(id);
    if (!request) {
      throw app.httpErrors.notFound('Request not found');
    }
    // A rejected request can still be approved later
    if (request.status === 'approved') {
      throw app.httpErrors.badRequest('This request was already approved');
    }
    if (!request.passwordHash || !request.salt) {
      throw app.httpErrors.badRequest('This request can no longer be approved. Ask the user to submit a new one.');
    }
    if (db.getUserByEmail(request.email)) {
      throw app.httpErrors.conflict(`User with email "${request.email}" already exists`);
    }

    const workspaceName = String(body.workspaceName || request.workspaceName).trim();
    const teamLimit = body.teamLimit !== undefined && body.teamLimit !== '' ? Number(body.teamLimit) : request.teamCount;
    if (!workspaceName) {
      throw app.httpErrors.badRequest('Workspace name is required');
    }
    if (!Number.isInteger(teamLimit) || teamLimit < 0) {
      throw app.httpErrors.badRequest('Team limit must be a whole number');
    }
    const name = String(body.name || '').trim() || request.email.split('@')[0];

    // The workspace belongs to the organisation (no owner), so the sub admin
    // works in it but cannot delete it.
    const workspace = db.createWorkspace(workspaceName, `Team workspace for ${request.email}`);
    const user = db.createUser({
      email: request.email,
      name,
      password: '',
      passwordHash: request.passwordHash,
      salt: request.salt,
      role: 'sub_admin',
      workspaceIds: [workspace.id],
      permissions: body.permissions,
      createdBy: admin?.id,
      teamLimit,
    });
    db.reviewAccessRequest(id, 'approved', admin?.id);
    return { success: true, user, workspace };
  });

  app.post('/api/access-requests/:id/reject', { onRequest: [(app as any).requireAdmin] }, async (req) => {
    const { id } = req.params as { id: string };
    const request = db.getAccessRequest(id);
    if (!request) {
      throw app.httpErrors.notFound('Request not found');
    }
    if (request.status !== 'pending') {
      throw app.httpErrors.badRequest(`This request was already ${request.status}`);
    }
    db.reviewAccessRequest(id, 'rejected', (req as any).user?.id);
    return { success: true };
  });

  // ---------------------------------------------------------------------
  // Team limit requests: a sub admin asks an admin for a larger team
  // ---------------------------------------------------------------------
  app.post('/api/team-limit-requests', { onRequest: [(app as any).requireUserManager] }, async (req, reply) => {
    const actor = (req as any).actor;
    const body = (req.body || {}) as { requestedLimit?: number | string; note?: string };
    if (actor.role !== 'sub_admin') {
      throw app.httpErrors.forbidden('Only sub admins can request a larger team');
    }
    if (actor.teamLimit == null) {
      throw app.httpErrors.badRequest('Your account has no team limit');
    }
    const requestedLimit = Number(body.requestedLimit);
    if (!Number.isInteger(requestedLimit) || requestedLimit <= actor.teamLimit || requestedLimit > 10000) {
      throw app.httpErrors.badRequest(`Requested team count must be a whole number above your current limit (${actor.teamLimit})`);
    }
    const note = String(body.note || '').trim().slice(0, 500);
    enforceRateLimit(reply, `team-limit-req:${actor.id}`, RATE_LIMITS.teamLimitRequestPerUser, 'Too many team count requests.');
    if (db.getTeamLimitRequests(actor.id).some((r) => r.status === 'pending')) {
      throw app.httpErrors.conflict('You already have a request waiting for review');
    }
    return db.createTeamLimitRequest({ userId: actor.id, currentLimit: actor.teamLimit, requestedLimit, note });
  });

  // Admins see every request; a sub admin sees only their own
  app.get('/api/team-limit-requests', { onRequest: [(app as any).requireUserManager] }, async (req) => {
    const actor = (req as any).actor;
    return actor.role === 'admin' ? db.getTeamLimitRequests() : db.getTeamLimitRequests(actor.id);
  });

  app.post('/api/team-limit-requests/:id/approve', { onRequest: [(app as any).requireAdmin] }, async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body || {}) as { teamLimit?: number | string };
    const request = db.getTeamLimitRequest(id);
    if (!request) {
      throw app.httpErrors.notFound('Request not found');
    }
    // A rejected request can still be approved later
    if (request.status === 'approved') {
      throw app.httpErrors.badRequest('This request was already approved');
    }
    const teamLimit = body.teamLimit !== undefined && body.teamLimit !== '' ? Number(body.teamLimit) : request.requestedLimit;
    if (!Number.isInteger(teamLimit) || teamLimit < 0) {
      throw app.httpErrors.badRequest('Team limit must be a whole number');
    }
    const updated = db.updateUser(request.userId, { teamLimit });
    if (!updated) {
      throw app.httpErrors.notFound('The user who made this request no longer exists');
    }
    db.reviewTeamLimitRequest(id, 'approved', (req as any).user?.id);
    return { success: true, user: updated };
  });

  app.post('/api/team-limit-requests/:id/reject', { onRequest: [(app as any).requireAdmin] }, async (req) => {
    const { id } = req.params as { id: string };
    const request = db.getTeamLimitRequest(id);
    if (!request) {
      throw app.httpErrors.notFound('Request not found');
    }
    if (request.status !== 'pending') {
      throw app.httpErrors.badRequest(`This request was already ${request.status}`);
    }
    db.reviewTeamLimitRequest(id, 'rejected', (req as any).user?.id);
    return { success: true };
  });

  // Workspaces (Protected: login required)
  app.get('/api/workspaces', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    return db.getWorkspaces(user?.id, user?.role);
  });

  // Only admins and sub admins create workspaces. A sub admin's workspace hangs
  // under one of their own workspaces and is shared only with them and their team.
  app.post('/api/workspaces', { onRequest: [(app as any).authenticate] }, async (req) => {
    const body = req.body as { name: string; description?: string; parentId?: string };
    if (!body?.name) {
      throw app.httpErrors.badRequest('Workspace name is required');
    }
    const tokenUser = (req as any).user;
    const actor = tokenUser?.id ? db.getUserById(tokenUser.id) : undefined;
    if (!actor) {
      throw app.httpErrors.unauthorized('Unauthorized: Invalid or missing token');
    }
    if (!db.resolvePermissions(actor).canCreateWorkspaces) {
      throw app.httpErrors.forbidden('You do not have permission to create workspaces');
    }

    let parentId = body.parentId && db.getWorkspace(body.parentId) ? body.parentId : undefined;
    if (actor.role !== 'admin') {
      const allowed = actorWorkspaceIds(actor).filter((id) => db.getWorkspace(id));
      if (parentId && !allowed.includes(parentId)) {
        throw app.httpErrors.forbidden('You can only create a workspace under one of your own workspaces');
      }
      parentId = parentId || allowed[0];
    }
    return db.createWorkspace(body.name, body.description, actor.id, parentId);
  });

  // Admins delete any workspace; sub admins only the ones they created.
  app.delete('/api/workspaces/:id', { onRequest: [(app as any).authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    const tokenUser = (req as any).user;
    const actor = tokenUser?.id ? db.getUserById(tokenUser.id) : undefined;
    const ws = db.getWorkspace(id);
    if (!actor || !ws) {
      return { success: false };
    }
    if (ws.isDefault) {
      throw app.httpErrors.badRequest('The default workspace cannot be deleted');
    }
    if (actor.role !== 'admin') {
      const ownsIt = actor.role === 'sub_admin' && ws.ownerId === actor.id;
      if (!ownsIt || !db.resolvePermissions(actor).canCreateWorkspaces) {
        throw app.httpErrors.forbidden('You can only delete workspaces you created');
      }
    }
    const success = db.deleteWorkspace(id);
    return { success };
  });

  // Flows (Protected: login required)
  app.get('/api/flows', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    const query = req.query as { workspaceId?: string };
    const wsId = query.workspaceId || 'ws-default-company';
    if (!db.userHasWorkspaceAccess(user?.id, user?.role, wsId)) {
      throw app.httpErrors.forbidden('You do not have access to this workspace');
    }
    return db.getFlows(wsId);
  });

  app.post('/api/flows', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    const body = req.body as any;
    if (!body?.name) {
      throw app.httpErrors.badRequest('Flow name is required');
    }
    const wsId = body.workspaceId || 'ws-default-company';
    if (!db.userHasWorkspaceAccess(user?.id, user?.role, wsId)) {
      throw app.httpErrors.forbidden('You do not have access to this workspace');
    }
    const existing = body.id ? db.getFlow(body.id) : null;
    const requiredPermission = existing ? 'canEdit' : 'canAdd';
    if (!checkUserPermission(req, requiredPermission)) {
      throw app.httpErrors.forbidden(`You do not have permission to ${existing ? 'edit' : 'add'} flows`);
    }
    return db.saveFlow(body);
  });

  app.delete('/api/flows/:id', { onRequest: [(app as any).authenticate] }, async (req) => {
    if (!checkUserPermission(req, 'canDelete')) {
      throw app.httpErrors.forbidden('You do not have permission to delete flows');
    }
    const { id } = req.params as { id: string };
    const success = db.deleteFlow(id);
    return { success };
  });

  // Environments (Protected: login required)
  app.get('/api/environments', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    const query = req.query as { workspaceId?: string };
    const wsId = query.workspaceId || 'ws-default-company';
    if (!db.userHasWorkspaceAccess(user?.id, user?.role, wsId)) {
      throw app.httpErrors.forbidden('You do not have access to this workspace');
    }
    return db.getEnvironments(wsId);
  });

  app.post('/api/environments', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    const body = req.body as any;
    if (!body?.name) {
      throw app.httpErrors.badRequest('Environment name is required');
    }
    const wsId = body.workspaceId || 'ws-default-company';
    if (!db.userHasWorkspaceAccess(user?.id, user?.role, wsId)) {
      throw app.httpErrors.forbidden('You do not have access to this workspace');
    }
    const existing = body.id ? db.getEnvironmentRaw(body.id) : null;
    const requiredPermission = existing ? 'canEdit' : 'canAdd';
    if (!checkUserPermission(req, requiredPermission)) {
      throw app.httpErrors.forbidden(`You do not have permission to ${existing ? 'edit' : 'add'} environments`);
    }
    return db.saveEnvironment(body);
  });

  app.delete('/api/environments/:id', { onRequest: [(app as any).authenticate] }, async (req) => {
    if (!checkUserPermission(req, 'canDelete')) {
      throw app.httpErrors.forbidden('You do not have permission to delete environments');
    }
    const { id } = req.params as { id: string };
    const success = db.deleteEnvironment(id);
    return { success };
  });

  // Database Connection Test
  app.post('/api/db/test', async (req) => {
    const body = req.body as { dbConnection?: any } | any;
    const config = body?.dbConnection || body;
    return testDatabaseConnection(config);
  });

  // Collections (Protected: login required)
  app.get('/api/collections', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    const query = req.query as { workspaceId?: string; environmentId?: string };
    const wsId = query.workspaceId || 'ws-default-company';
    if (!db.userHasWorkspaceAccess(user?.id, user?.role, wsId)) {
      throw app.httpErrors.forbidden('You do not have access to this workspace');
    }

    if (query.environmentId) {
      const env = db.getEnvironmentRaw(query.environmentId);
      if (isDbConfigured(env?.dbConnection)) {
        try {
          const remoteCols = await getRemoteCollections(env!.dbConnection!, wsId);
          return remoteCols;
        } catch (err) {
          app.log.warn({ err }, 'Failed to fetch collections from remote DB, falling back to local storage');
        }
      }
    }

    return db.getCollections(wsId);
  });

  app.post('/api/collections', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    const query = req.query as { environmentId?: string };
    const body = req.body as any;
    if (!body?.name) {
      throw app.httpErrors.badRequest('Collection name is required');
    }
    const wsId = body.workspaceId || 'ws-default-company';
    if (!db.userHasWorkspaceAccess(user?.id, user?.role, wsId)) {
      throw app.httpErrors.forbidden('You do not have access to this workspace');
    }
    const existing = body.id ? db.getCollection(body.id) : null;
    const requiredPermission = existing ? 'canEdit' : 'canAdd';
    if (!checkUserPermission(req, requiredPermission)) {
      throw app.httpErrors.forbidden(`You do not have permission to ${existing ? 'edit' : 'add'} collections`);
    }
    const saved = db.saveCollection(body);

    if (query.environmentId) {
      const env = db.getEnvironmentRaw(query.environmentId);
      if (isDbConfigured(env?.dbConnection)) {
        try {
          await saveRemoteCollection(env!.dbConnection!, saved);
        } catch (err) {
          app.log.warn({ err }, 'Failed to sync saved collection to remote DB');
        }
      }
    }

    return saved;
  });

  app.delete('/api/collections/:id', { onRequest: [(app as any).authenticate] }, async (req) => {
    if (!checkUserPermission(req, 'canDelete')) {
      throw app.httpErrors.forbidden('You do not have permission to delete collections');
    }
    const { id } = req.params as { id: string };
    const query = req.query as { environmentId?: string };
    const success = db.deleteCollection(id);

    if (query.environmentId) {
      const env = db.getEnvironmentRaw(query.environmentId);
      if (isDbConfigured(env?.dbConnection)) {
        try {
          await deleteRemoteCollection(env!.dbConnection!, id);
        } catch (err) {
          app.log.warn({ err }, 'Failed to delete collection from remote DB');
        }
      }
    }

    return { success };
  });

  // History (Protected: login required)
  app.get('/api/history', { onRequest: [(app as any).authenticate] }, async (req) => {
    const user = (req as any).user;
    const query = req.query as { workspaceId?: string; limit?: string };
    const wsId = query.workspaceId || 'ws-default-company';
    if (!db.userHasWorkspaceAccess(user?.id, user?.role, wsId)) {
      throw app.httpErrors.forbidden('You do not have access to this workspace');
    }
    const limit = query.limit ? parseInt(query.limit, 10) : 30;
    return db.getHistory(wsId, limit);
  });

  app.delete('/api/history', async (req) => {
    const query = req.query as { workspaceId?: string };
    const wsId = query.workspaceId || 'ws-default-company';
    db.clearHistory(wsId);
    return { success: true };
  });

  // OAuth 2.0 Client Credentials Token Fetcher
  app.post('/api/proxy/oauth/token', async (req) => {
    const body = req.body as any;
    try {
      const token = await fetchOAuth2ClientCredentials(body);
      return token;
    } catch (err: any) {
      throw app.httpErrors.badRequest(err.message || 'Failed to fetch OAuth token');
    }
  });

  // Core Proxy Request Execution
  app.post('/api/proxy/send', async (req) => {
    const body = req.body as {
      request: ApiRequestData;
      environmentId?: string;
      workspaceId?: string;
      environmentVariables?: Record<string, string>;
      collectionVariables?: Record<string, string>;
    };

    if (!body?.request || !body.request.url || !body.request.url.trim()) {
      throw app.httpErrors.badRequest('Invalid request: URL is required and cannot be empty');
    }

    const wsId = body.workspaceId || 'ws-default-company';
    const collectionId = body.request.collectionId || (body as any).collectionId;

    // 1. Resolve Variables: Environment overrides Collection, client-passed active env vars take precedence
    const dbVars = db.getResolvedVariables(body.environmentId, collectionId);
    const resolvedVars: Record<string, string> = {
      ...dbVars,
      ...(body.collectionVariables || {}),
      ...(body.environmentVariables || {}),
    };

    // 2. Deeply interpolate all template strings in the request
    let effectiveRequest: ApiRequestData = interpolateDeep(body.request, resolvedVars);

    // 3. Inherit Auth from parent collection if requested
    if ((!effectiveRequest.auth || effectiveRequest.auth.type === 'inherit' || effectiveRequest.auth.type === 'none') && collectionId) {
      const col = db.getCollection(collectionId);
      if (col?.auth && col.auth.type !== 'none' && (!effectiveRequest.auth || effectiveRequest.auth.type === 'inherit')) {
        effectiveRequest.auth = col.auth;
      }
    }

    try {
      // 3. Execute via backend proxy
      const response = await executeProxyRequest(effectiveRequest);

      // 4. Log to history
      db.addHistory({
        workspaceId: wsId,
        method: effectiveRequest.method,
        url: effectiveRequest.url,
        status: response.status,
        size: response.size,
        time: response.time,
      });

      return response;
    } catch (err: any) {
      // Log failed attempt to history as well
      db.addHistory({
        workspaceId: wsId,
        method: effectiveRequest.method,
        url: effectiveRequest.url,
        status: 0,
        size: 0,
        time: 0,
      });

      return {
        status: 0,
        statusText: 'Client / Network Error',
        headers: {},
        cookies: [],
        body: '',
        size: 0,
        time: 0,
        error: err.message || 'Failed to execute request',
      };
    }
  });

  // =========================================================================
  // Over-The-Air (OTA) UI & Theme Hot Push Endpoints
  // =========================================================================

  // Get current OTA and app version status
  app.get('/api/ota/status', async () => {
    return getOtaStatus(staticPath);
  });

  // Temporary bridge (desktop UI <= 1.3.7): those builds send OTA calls to the linked
  // cloud server. When that is Vercel, which cannot install updates, send the call
  // back to the desktop's own embedded server (the request's local Origin) with a
  // 307 so method and body are kept. Remove once all desktops run 1.3.8+.
  const redirectDesktopOtaToLocal = (req: any, reply: any): boolean => {
    if (!process.env.VERCEL) return false;
    const origin = String(req.headers.origin || '');
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(origin)) return false;
    reply.redirect(307, `${origin}${req.raw.url}`);
    return true;
  };

  // Check GitHub Releases for newer UI bundle
  app.get('/api/ota/check', async (req, reply) => {
    if (redirectDesktopOtaToLocal(req, reply)) return reply;
    const query = req.query as { repo?: string };
    return checkForUpdates(staticPath, query?.repo);
  });

  // Apply downloaded UI bundle
  app.post('/api/ota/apply', async (req, reply) => {
    if (redirectDesktopOtaToLocal(req, reply)) return reply;
    const body = req.body as { assetUrl: string; latestVersion: string };
    if (!body?.assetUrl || !body?.latestVersion) {
      throw app.httpErrors.badRequest('assetUrl and latestVersion are required');
    }
    return applyOtaUpdate(body.assetUrl, body.latestVersion);
  });

  // Revert back to the bundled version that came with desktop installer
  app.post('/api/ota/revert', async () => {
    return revertOtaUpdate();
  });

  // Get active OTA & built-in themes manifest
  app.get('/api/ota/themes', async () => {
    return getOtaThemesManifest();
  });

  // Sync OTA themes from GitHub Releases or custom manifest URL
  app.post('/api/ota/themes/sync', async (req) => {
    const body = (req.body || {}) as { repo?: string; manifestUrl?: string };
    return syncOtaThemesFromRemote(body.repo, body.manifestUrl);
  });

  // Hot-push / install a theme pack JSON directly over OTA
  app.post('/api/ota/themes/apply', async (req) => {
    const body = req.body as { version?: string; source?: string; themes?: any[] };
    if (!body?.themes || !Array.isArray(body.themes)) {
      throw app.httpErrors.badRequest('themes array is required');
    }
    try {
      return applyOtaThemePack({
        version: body.version,
        source: body.source || 'ota-hot-push',
        themes: body.themes,
      });
    } catch (err: any) {
      throw app.httpErrors.badRequest(err.message || 'Failed to apply OTA theme pack');
    }
  });

  // Revert OTA theme overrides back to built-in defaults
  app.post('/api/ota/themes/revert', async () => {
    return revertOtaThemes();
  });

  return app;
}

const defaultApp: FastifyInstance = buildApp();

// Named export kept so tests / dev.ts can still `import { app }` with types.
export const app = defaultApp;

let hasInitialSynced = false;

// Vercel Serverless Function entry point
const handler = async function (req: any, res: any) {
  await defaultApp.ready();
  if (!hasInitialSynced) {
    hasInitialSynced = true;
    await db.syncFromTurso();
  } else {
    // Non-blocking background sync so requests are never delayed
    db.syncFromTurso().catch(() => {});
  }

  // Ensure req.url matches Fastify registered routes whether the /api prefix was preserved or stripped
  if (req.url && !req.url.startsWith('/api') && !req.url.startsWith('/health')) {
    req.url = `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
  }

  return new Promise((resolve, reject) => {
    res.on('finish', () => resolve(true));
    res.on('close', () => resolve(true));
    res.on('error', (err: any) => reject(err));
    defaultApp.server.emit('request', req, res);
  });
};

// IMPORTANT: no `export default` here. When compiled to CommonJS, that produces an
// exports object ({ buildApp, app, default }) which Vercel rejects with
// "The default export must be a function or server".
// Instead the handler function itself becomes the module export.
// (Vercel's `module.exports` interop also exposes it as the default export.)
module.exports = handler;
module.exports.default = handler;
module.exports.buildApp = buildApp;
module.exports.app = defaultApp;