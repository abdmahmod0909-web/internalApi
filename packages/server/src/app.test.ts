import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from './app.js';
import type { FastifyInstance } from 'fastify';

describe('Fastify Server Integration Tests', () => {
  let app: FastifyInstance;
  let adminToken: string;

  beforeAll(async () => {
    app = buildApp();
    await app.ready();

    // Authenticate as default admin
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        email: process.env.ADMIN_EMAIL || 'admin@internalapi.local',
        password: process.env.ADMIN_PASSWORD || 'admin123456',
      },
    });

    const data = JSON.parse(loginRes.payload);
    adminToken = data.token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns healthy status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.status).toBe('ok');
    expect(body.service).toBe('internalapi-backend');
  });

  it('GET /api/workspaces returns workspaces list for admin', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/workspaces',
      headers: { authorization: `Bearer ${adminToken}` },
    });

    expect(res.statusCode).toBe(200);
    const workspaces = JSON.parse(res.payload);
    expect(Array.isArray(workspaces)).toBe(true);
    expect(workspaces.length).toBeGreaterThan(0);
  });

  it('creates, lists, and deletes a workspace', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: 'Payments Squad', description: 'Payments and checkout flows' },
    });
    expect(createRes.statusCode).toBe(200);
    const created = JSON.parse(createRes.payload);
    expect(created.name).toBe('Payments Squad');
    expect(created.id).toBeDefined();

    // Verify it appears in the list
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/workspaces',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    const list = JSON.parse(listRes.payload);
    expect(list.some((w: any) => w.id === created.id)).toBe(true);

    // Delete it
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/workspaces/${created.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(delRes.statusCode).toBe(200);
    expect(JSON.parse(delRes.payload).success).toBe(true);
  });

  it('creates, fetches, and deletes flows with workspace isolation', async () => {
    const testWsId = 'ws-test-flow-isolation';
    // Create flow
    const flowRes = await app.inject({
      method: 'POST',
      url: '/api/flows',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        workspaceId: testWsId,
        name: 'Login & Fetch User Flow',
        description: 'Chained authentication flow',
        nodes: [
          {
            id: 'node-1',
            type: 'start',
            title: 'Start',
            config: { initialVars: [{ key: 'apiUrl', value: 'https://httpbin.org' }] },
          },
          {
            id: 'node-2',
            type: 'request',
            title: 'Auth Request',
            config: { method: 'POST', url: '{{apiUrl}}/post' },
          },
        ],
      },
    });
    expect(flowRes.statusCode).toBe(200);
    const savedFlow = JSON.parse(flowRes.payload);
    expect(savedFlow.id).toBeDefined();
    expect(savedFlow.nodes.length).toBe(2);

    // Query for that workspace
    const listRes = await app.inject({
      method: 'GET',
      url: `/api/flows?workspaceId=${testWsId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    const flows = JSON.parse(listRes.payload);
    expect(Array.isArray(flows)).toBe(true);
    expect(flows.some((f: any) => f.id === savedFlow.id)).toBe(true);

    // Delete flow
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/flows/${savedFlow.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(delRes.statusCode).toBe(200);
    expect(JSON.parse(delRes.payload).success).toBe(true);
  });

  it('GET /api/collections returns collections and folders', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/collections',
      headers: { authorization: `Bearer ${adminToken}` },
    });

    expect(res.statusCode).toBe(200);
    const collections = JSON.parse(res.payload);
    expect(Array.isArray(collections)).toBe(true);
  });

  describe('User Workspace Access & Role Management', () => {
    let userOneToken: string;
    let userOneId: string;
    let workspaceOneId: string;
    let workspaceTwoId: string;

    it('admin creates workspace one and workspace two', async () => {
      const ws1 = await app.inject({
        method: 'POST',
        url: '/api/workspaces',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { name: 'Workspace One', description: 'Restricted workspace 1' },
      });
      expect(ws1.statusCode).toBe(200);
      workspaceOneId = JSON.parse(ws1.payload).id;

      const ws2 = await app.inject({
        method: 'POST',
        url: '/api/workspaces',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { name: 'Workspace Two', description: 'Restricted workspace 2' },
      });
      expect(ws2.statusCode).toBe(200);
      workspaceTwoId = JSON.parse(ws2.payload).id;
    });

    it('admin creates user account one and links ONLY workspace one', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/users',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          email: 'account.one@company.internal',
          name: 'Account One',
          password: 'password123',
          role: 'editor',
          workspaceIds: [workspaceOneId],
        },
      });

      expect(res.statusCode).toBe(200);
      const user = JSON.parse(res.payload);
      expect(user.email).toBe('account.one@company.internal');
      expect(user.role).toBe('editor');
      expect(user.workspaceIds).toEqual([workspaceOneId]);
      userOneId = user.id;
    });

    it('user one can log in and see ONLY workspace one', async () => {
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: {
          email: 'account.one@company.internal',
          password: 'password123',
        },
      });

      expect(loginRes.statusCode).toBe(200);
      const data = JSON.parse(loginRes.payload);
      userOneToken = data.token;
      expect(data.user.workspaceIds).toEqual([workspaceOneId]);

      // Call GET /api/workspaces as user one
      const wsRes = await app.inject({
        method: 'GET',
        url: '/api/workspaces',
        headers: { authorization: `Bearer ${userOneToken}` },
      });

      expect(wsRes.statusCode).toBe(200);
      const userWorkspaces = JSON.parse(wsRes.payload);
      expect(Array.isArray(userWorkspaces)).toBe(true);
      expect(userWorkspaces.length).toBe(1);
      expect(userWorkspaces[0].id).toBe(workspaceOneId);
      expect(userWorkspaces[0].name).toBe('Workspace One');
    });

    it('user one is forbidden from accessing collections/flows in workspace two', async () => {
      const colRes = await app.inject({
        method: 'GET',
        url: `/api/collections?workspaceId=${workspaceTwoId}`,
        headers: { authorization: `Bearer ${userOneToken}` },
      });
      expect(colRes.statusCode).toBe(403);

      const flowRes = await app.inject({
        method: 'GET',
        url: `/api/flows?workspaceId=${workspaceTwoId}`,
        headers: { authorization: `Bearer ${userOneToken}` },
      });
      expect(flowRes.statusCode).toBe(403);
    });

    it('admin can edit user one role and link workspace two', async () => {
      const updateRes = await app.inject({
        method: 'PATCH',
        url: `/api/users/${userOneId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          name: 'Account One Renamed',
          role: 'viewer',
          workspaceIds: [workspaceOneId, workspaceTwoId],
        },
      });

      expect(updateRes.statusCode).toBe(200);
      const updatedUser = JSON.parse(updateRes.payload);
      expect(updatedUser.name).toBe('Account One Renamed');
      expect(updatedUser.role).toBe('viewer');
      expect(updatedUser.workspaceIds).toEqual([workspaceOneId, workspaceTwoId]);

      // Verify user one can now see both workspaces
      const wsRes = await app.inject({
        method: 'GET',
        url: '/api/workspaces',
        headers: { authorization: `Bearer ${userOneToken}` },
      });

      expect(wsRes.statusCode).toBe(200);
      const userWorkspaces = JSON.parse(wsRes.payload);
      expect(userWorkspaces.length).toBe(2);
      expect(userWorkspaces.map((w: any) => w.id)).toContain(workspaceOneId);
      expect(userWorkspaces.map((w: any) => w.id)).toContain(workspaceTwoId);
    });

    it('admin can clean up test user and workspaces', async () => {
      const delUser = await app.inject({
        method: 'DELETE',
        url: `/api/users/${userOneId}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(delUser.statusCode).toBe(200);

      await app.inject({
        method: 'DELETE',
        url: `/api/workspaces/${workspaceOneId}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });

      await app.inject({
        method: 'DELETE',
        url: `/api/workspaces/${workspaceTwoId}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
    });
  });

  describe('Granular User Permissions Enforcement (canAdd, canEdit, canDelete)', () => {
    let permsUserId: string;
    let permsUserToken: string;
    const testColId = 'col-perms-test-123';

    it('admin creates an editor user with restricted permissions (canAdd: true, canEdit: false, canDelete: false)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/users',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          email: 'perms.test@company.internal',
          name: 'Permissions Test User',
          password: 'password123',
          role: 'editor',
          permissions: {
            canAdd: true,
            canEdit: false,
            canDelete: false,
          },
        },
      });

      expect(res.statusCode).toBe(200);
      const user = JSON.parse(res.payload);
      expect(user.email).toBe('perms.test@company.internal');
      expect(user.permissions).toMatchObject({
        canAdd: true,
        canEdit: false,
        canDelete: false,
      });
      permsUserId = user.id;
    });

    it('restricted user logs in and receives permissions in payload', async () => {
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: {
          email: 'perms.test@company.internal',
          password: 'password123',
        },
      });

      expect(loginRes.statusCode).toBe(200);
      const data = JSON.parse(loginRes.payload);
      permsUserToken = data.token;
      expect(data.user.permissions).toMatchObject({
        canAdd: true,
        canEdit: false,
        canDelete: false,
      });
    });

    it('restricted user can add a new collection (canAdd = true)', async () => {
      const addRes = await app.inject({
        method: 'POST',
        url: '/api/collections',
        headers: { authorization: `Bearer ${permsUserToken}` },
        payload: {
          id: testColId,
          name: 'Perms Test Collection',
          workspaceId: 'ws-default-company',
          folders: [],
          requests: [],
        },
      });

      expect(addRes.statusCode).toBe(200);
      const saved = JSON.parse(addRes.payload);
      expect(saved.id).toBe(testColId);
    });

    it('restricted user cannot edit the existing collection (canEdit = false)', async () => {
      const editRes = await app.inject({
        method: 'POST',
        url: '/api/collections',
        headers: { authorization: `Bearer ${permsUserToken}` },
        payload: {
          id: testColId,
          name: 'Renamed By Restricted User',
          workspaceId: 'ws-default-company',
          folders: [],
          requests: [],
        },
      });

      expect(editRes.statusCode).toBe(403);
      const body = JSON.parse(editRes.payload);
      expect(body.message).toContain('permission to edit collections');
    });

    it('restricted user cannot delete the collection (canDelete = false)', async () => {
      const delRes = await app.inject({
        method: 'DELETE',
        url: `/api/collections/${testColId}`,
        headers: { authorization: `Bearer ${permsUserToken}` },
      });

      expect(delRes.statusCode).toBe(403);
      const body = JSON.parse(delRes.payload);
      expect(body.message).toContain('permission to delete collections');
    });

    it('admin grants canEdit and canDelete permissions to the user', async () => {
      const updateRes = await app.inject({
        method: 'PATCH',
        url: `/api/users/${permsUserId}`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          permissions: {
            canAdd: true,
            canEdit: true,
            canDelete: true,
          },
        },
      });

      expect(updateRes.statusCode).toBe(200);
      const updated = JSON.parse(updateRes.payload);
      expect(updated.permissions).toMatchObject({
        canAdd: true,
        canEdit: true,
        canDelete: true,
      });
    });

    it('user can now edit and delete the collection after permissions updated', async () => {
      // Edit collection
      const editRes = await app.inject({
        method: 'POST',
        url: '/api/collections',
        headers: { authorization: `Bearer ${permsUserToken}` },
        payload: {
          id: testColId,
          name: 'Renamed Perms Collection',
          workspaceId: 'ws-default-company',
          folders: [],
          requests: [],
        },
      });
      expect(editRes.statusCode).toBe(200);

      // Delete collection
      const delRes = await app.inject({
        method: 'DELETE',
        url: `/api/collections/${testColId}`,
        headers: { authorization: `Bearer ${permsUserToken}` },
      });
      expect(delRes.statusCode).toBe(200);
    });

    it('cleans up permissions test user', async () => {
      const delUser = await app.inject({
        method: 'DELETE',
        url: `/api/users/${permsUserId}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(delUser.statusCode).toBe(200);
    });
  });

  describe('Postman Collection Settings (Overview, Auth, Scripts, Variables)', () => {
    const colId = 'col-postman-settings-test';

    it('saves a collection with overview, auth, preScript, postScript, and collectionVariables', async () => {
      const saveRes = await app.inject({
        method: 'POST',
        url: '/api/collections',
        headers: { authorization: `Bearer ${adminToken}` },
        payload: {
          id: colId,
          workspaceId: 'ws-default-company',
          name: 'Postman Integration Collection',
          description: '# E-Commerce Service\nFull suite of payments and inventory endpoints.',
          auth: {
            type: 'bearer',
            bearer: { token: 'jwt-col-token-xyz' },
          },
          preScript: 'pm.collectionVariables.set("apiVersion", "v2");',
          postScript: 'pm.test("Status is 200", () => { pm.response.to.have.status(200); });',
          collectionVariables: [
            {
              id: 'var-1',
              key: 'baseUrl',
              value: 'https://shop.example.com',
              isEnabled: true,
            },
            {
              id: 'var-2',
              key: 'apiKey',
              value: 'secret-key-123',
              isSecret: true,
              isEnabled: true,
            },
          ],
          sortOrder: 0,
          folders: [],
          requests: [],
        },
      });

      expect(saveRes.statusCode).toBe(200);
      const saved = JSON.parse(saveRes.payload);
      expect(saved.id).toBe(colId);
      expect(saved.name).toBe('Postman Integration Collection');
      expect(saved.auth?.type).toBe('bearer');
      expect(saved.auth?.bearer?.token).toBe('jwt-col-token-xyz');
      expect(saved.preScript).toContain('apiVersion');
      expect(saved.postScript).toContain('Status is 200');
      expect(saved.collectionVariables.length).toBe(2);
    });

    it('fetches the saved collection and preserves all collection settings', async () => {
      const getRes = await app.inject({
        method: 'GET',
        url: '/api/collections?workspaceId=ws-default-company',
        headers: { authorization: `Bearer ${adminToken}` },
      });

      expect(getRes.statusCode).toBe(200);
      const cols = JSON.parse(getRes.payload);
      const found = cols.find((c: any) => c.id === colId);
      expect(found).toBeDefined();
      expect(found.description).toContain('E-Commerce Service');
      expect(found.auth?.bearer?.token).toBe('jwt-col-token-xyz');
      expect(found.collectionVariables[0].key).toBe('baseUrl');
    });

    it('cleans up test collection', async () => {
      const delRes = await app.inject({
        method: 'DELETE',
        url: `/api/collections/${colId}`,
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(delRes.statusCode).toBe(200);
    });
  });
  describe('Sub Admin: scoped users and team workspaces', () => {
    const call = (method: string, url: string, token: string, payload?: any) =>
      app.inject({ method: method as any, url, headers: { authorization: `Bearer ${token}` }, payload });
    const login = async (email: string, password: string) => {
      const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
      return JSON.parse(res.payload);
    };

    let wsA: string;
    let wsB: string;
    let subToken: string;
    let subId: string;
    let editorToken: string;
    let adminMemberId: string;
    let memberId: string;
    let childWsId: string;

    it('admin sets up two workspaces, a sub admin on A and an editor on A', async () => {
      wsA = JSON.parse((await call('POST', '/api/workspaces', adminToken, { name: 'Team A' })).payload).id;
      wsB = JSON.parse((await call('POST', '/api/workspaces', adminToken, { name: 'Team B' })).payload).id;

      const sub = await call('POST', '/api/users', adminToken, {
        email: 'sub.admin@company.internal',
        name: 'Sub Admin',
        password: 'password123',
        role: 'sub_admin',
        workspaceIds: [wsA],
      });
      expect(sub.statusCode).toBe(200);
      const subUser = JSON.parse(sub.payload);
      subId = subUser.id;
      expect(subUser.role).toBe('sub_admin');
      expect(subUser.permissions.canAddUsers).toBe(true);
      expect(subUser.permissions.canCreateWorkspaces).toBe(true);

      const ed = await call('POST', '/api/users', adminToken, {
        email: 'admin.member@company.internal',
        name: 'Admin Member',
        password: 'password123',
        role: 'editor',
        workspaceIds: [wsA],
      });
      adminMemberId = JSON.parse(ed.payload).id;
      // Management permissions never apply to editors
      expect(JSON.parse(ed.payload).permissions.canCreateWorkspaces).toBe(false);

      subToken = (await login('sub.admin@company.internal', 'password123')).token;
      editorToken = (await login('admin.member@company.internal', 'password123')).token;
    });

    it('editor cannot create workspaces or list users', async () => {
      expect((await call('POST', '/api/workspaces', editorToken, { name: 'Nope' })).statusCode).toBe(403);
      expect((await call('GET', '/api/users', editorToken)).statusCode).toBe(403);
    });

    it('sub admin sees only their own workspace', async () => {
      const list = JSON.parse((await call('GET', '/api/workspaces', subToken)).payload);
      expect(list.map((w: any) => w.id)).toEqual([wsA]);
      expect((await call('GET', `/api/collections?workspaceId=${wsB}`, subToken)).statusCode).toBe(403);
    });

    it('sub admin adds users only as editor/viewer and only inside their workspaces', async () => {
      expect(
        (await call('POST', '/api/users', subToken, {
          email: 'x1@company.internal', name: 'X', password: 'password123', role: 'admin',
        })).statusCode
      ).toBe(403);
      expect(
        (await call('POST', '/api/users', subToken, {
          email: 'x2@company.internal', name: 'X', password: 'password123', role: 'sub_admin',
        })).statusCode
      ).toBe(403);
      // Workspace B is outside the sub admin's reach
      expect(
        (await call('POST', '/api/users', subToken, {
          email: 'x3@company.internal', name: 'X', password: 'password123', workspaceIds: [wsB],
        })).statusCode
      ).toBe(400);

      const ok = await call('POST', '/api/users', subToken, {
        email: 'team.member@company.internal',
        name: 'Team Member',
        password: 'password123',
        role: 'editor',
        workspaceIds: [wsA, wsB],
        permissions: { canAdd: true, canEdit: true, canDelete: false, canAddUsers: true },
      });
      expect(ok.statusCode).toBe(200);
      const member = JSON.parse(ok.payload);
      memberId = member.id;
      expect(member.workspaceIds).toEqual([wsA]);
      expect(member.createdBy).toBe(subId);
      expect(member.permissions.canDelete).toBe(false);
      expect(member.permissions.canAddUsers).toBe(false);
    });

    it('sub admin sees only themselves and users they added, never admins', async () => {
      const users = JSON.parse((await call('GET', '/api/users', subToken)).payload);
      expect(users.map((u: any) => u.id).sort()).toEqual([subId, memberId].sort());
      expect(users.some((u: any) => u.role === 'admin')).toBe(false);
    });

    it('sub admin cannot edit, reset or delete users they did not add', async () => {
      expect((await call('PATCH', `/api/users/${adminMemberId}`, subToken, { name: 'Hacked' })).statusCode).toBe(404);
      expect(
        (await call('POST', `/api/users/${adminMemberId}/reset-password`, subToken, { newPassword: 'password999' })).statusCode
      ).toBe(404);
      expect((await call('DELETE', `/api/users/${adminMemberId}`, subToken)).statusCode).toBe(404);
      // Nor promote their own users
      expect((await call('PATCH', `/api/users/${memberId}`, subToken, { role: 'admin' })).statusCode).toBe(403);
    });

    it('a workspace created by the sub admin is a child shared only with their team', async () => {
      const res = await call('POST', '/api/workspaces', subToken, { name: 'Team A - Mobile', parentId: wsA });
      expect(res.statusCode).toBe(200);
      const ws = JSON.parse(res.payload);
      childWsId = ws.id;
      expect(ws.parentId).toBe(wsA);
      expect(ws.ownerId).toBe(subId);

      // Under a workspace they do not belong to: refused
      expect((await call('POST', '/api/workspaces', subToken, { name: 'Bad', parentId: wsB })).statusCode).toBe(403);

      const memberToken = (await login('team.member@company.internal', 'password123')).token;
      const memberWs = JSON.parse((await call('GET', '/api/workspaces', memberToken)).payload).map((w: any) => w.id);
      expect(memberWs).toContain(childWsId);

      // The editor on workspace A who is not on the sub admin's team does not get it
      const otherWs = JSON.parse((await call('GET', '/api/workspaces', editorToken)).payload).map((w: any) => w.id);
      expect(otherWs).not.toContain(childWsId);
      expect((await call('GET', `/api/collections?workspaceId=${childWsId}`, editorToken)).statusCode).toBe(403);
    });

    it('sub admin deletes only workspaces they created', async () => {
      expect((await call('DELETE', `/api/workspaces/${wsA}`, subToken)).statusCode).toBe(403);
      const del = await call('DELETE', `/api/workspaces/${childWsId}`, subToken);
      expect(JSON.parse(del.payload).success).toBe(true);
      // The default workspace survives any delete
      const all = JSON.parse((await call('GET', '/api/workspaces', adminToken)).payload);
      expect(all.some((w: any) => w.isDefault)).toBe(true);
    });

    it('admin can switch off a sub admin permission', async () => {
      const upd = await call('PATCH', `/api/users/${subId}`, adminToken, {
        permissions: { canAdd: true, canEdit: true, canDelete: true, canAddUsers: true, canDeleteUsers: false, canCreateWorkspaces: false },
      });
      expect(upd.statusCode).toBe(200);
      expect((await call('DELETE', `/api/users/${memberId}`, subToken)).statusCode).toBe(403);
      expect((await call('POST', '/api/workspaces', subToken, { name: 'Nope', parentId: wsA })).statusCode).toBe(403);
    });

    it('cleans up', async () => {
      for (const id of [memberId, adminMemberId, subId]) {
        expect((await call('DELETE', `/api/users/${id}`, adminToken)).statusCode).toBe(200);
      }
      await call('DELETE', `/api/workspaces/${wsA}`, adminToken);
      await call('DELETE', `/api/workspaces/${wsB}`, adminToken);
    });
  });
  describe('Sub Admin account requests', () => {
    const call = (method: string, url: string, token?: string, payload?: any) =>
      app.inject({
        method: method as any,
        url,
        headers: token ? { authorization: `Bearer ${token}` } : {},
        payload,
      });
    const email = 'requester@company.internal';
    let requestId: string;
    let subToken: string;
    let subId: string;
    let wsId: string;
    let memberId: string;

    it('anyone can submit a request, with validation', async () => {
      expect((await call('POST', '/api/access-requests', undefined, { email: 'bad', password: 'password123', workspaceName: 'X', teamCount: 2 })).statusCode).toBe(400);
      expect((await call('POST', '/api/access-requests', undefined, { email, password: 'password123', workspaceName: 'X', teamCount: 0 })).statusCode).toBe(400);

      const ok = await call('POST', '/api/access-requests', undefined, {
        email, password: 'password123', workspaceName: 'Payments Team', teamCount: 1,
      });
      expect(ok.statusCode).toBe(200);
      // No duplicate while one is pending
      expect(
        (await call('POST', '/api/access-requests', undefined, { email, password: 'password123', workspaceName: 'Y', teamCount: 3 })).statusCode
      ).toBe(409);
      // Nothing exists yet: the requester cannot sign in
      expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: 'password123' } })).statusCode).toBe(401);
    });

    it('only admins can list requests, and no password data is returned', async () => {
      expect((await call('GET', '/api/access-requests')).statusCode).toBe(401);
      const list = JSON.parse((await call('GET', '/api/access-requests', adminToken)).payload);
      const mine = list.find((r: any) => r.email === email);
      expect(mine.status).toBe('pending');
      expect(mine.workspaceName).toBe('Payments Team');
      expect(mine.teamCount).toBe(1);
      expect(mine.passwordHash).toBeUndefined();
      expect(mine.salt).toBeUndefined();
      requestId = mine.id;
    });

    it('approval creates the workspace and a sub admin linked to it with the team limit', async () => {
      const res = await call('POST', `/api/access-requests/${requestId}/approve`, adminToken, {
        name: 'Requester',
        permissions: { canAdd: true, canEdit: true, canDelete: true, canAddUsers: true, canDeleteUsers: true, canCreateWorkspaces: false },
      });
      expect(res.statusCode).toBe(200);
      const { user, workspace } = JSON.parse(res.payload);
      subId = user.id;
      wsId = workspace.id;
      expect(workspace.name).toBe('Payments Team');
      expect(user.role).toBe('sub_admin');
      expect(user.workspaceIds).toEqual([wsId]);
      expect(user.teamLimit).toBe(1);
      expect(user.permissions.canCreateWorkspaces).toBe(false);
      // Cannot be approved twice
      expect((await call('POST', `/api/access-requests/${requestId}/approve`, adminToken, {})).statusCode).toBe(400);

      // Signs in with the password chosen in the request
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: 'password123' } });
      expect(login.statusCode).toBe(200);
      subToken = JSON.parse(login.payload).token;
    });

    it('the team limit caps how many users the sub admin can add', async () => {
      const first = await call('POST', '/api/users', subToken, { email: 'm1@company.internal', name: 'M1', password: 'password123' });
      expect(first.statusCode).toBe(200);
      memberId = JSON.parse(first.payload).id;
      const second = await call('POST', '/api/users', subToken, { email: 'm2@company.internal', name: 'M2', password: 'password123' });
      expect(second.statusCode).toBe(403);
      // A sub admin cannot raise their own or anyone's limit
      await call('PATCH', `/api/users/${memberId}`, subToken, { teamLimit: 99 });
      const users = JSON.parse((await call('GET', '/api/users', adminToken)).payload);
      expect(users.find((u: any) => u.id === memberId).teamLimit).toBeUndefined();
    });

    it('a sub admin can ask for a larger team and an admin approves it', async () => {
      // Must be above the current limit of 1
      expect((await call('POST', '/api/team-limit-requests', subToken, { requestedLimit: 1 })).statusCode).toBe(400);
      const res = await call('POST', '/api/team-limit-requests', subToken, { requestedLimit: 3, note: 'Two new hires' });
      expect(res.statusCode).toBe(200);
      const tlr = JSON.parse(res.payload);
      // One open request at a time
      expect((await call('POST', '/api/team-limit-requests', subToken, { requestedLimit: 5 })).statusCode).toBe(409);
      // The sub admin cannot approve their own request
      expect((await call('POST', `/api/team-limit-requests/${tlr.id}/approve`, subToken)).statusCode).toBe(403);

      const list = JSON.parse((await call('GET', '/api/team-limit-requests', adminToken)).payload);
      expect(list.find((r: any) => r.id === tlr.id).userEmail).toBe(email);

      // Rejected first, then re-approved
      expect((await call('POST', `/api/team-limit-requests/${tlr.id}/reject`, adminToken)).statusCode).toBe(200);
      expect((await call('POST', '/api/users', subToken, { email: 'm2@company.internal', name: 'M2', password: 'password123' })).statusCode).toBe(403);
      expect((await call('POST', `/api/team-limit-requests/${tlr.id}/approve`, adminToken)).statusCode).toBe(200);

      const second = await call('POST', '/api/users', subToken, { email: 'm2@company.internal', name: 'M2', password: 'password123' });
      expect(second.statusCode).toBe(200);
      await call('DELETE', `/api/users/${JSON.parse(second.payload).id}`, adminToken);
    });

    it('a rejected account request can be re-approved', async () => {
      const reEmail = 'second.chance@company.internal';
      await call('POST', '/api/access-requests', undefined, { email: reEmail, password: 'password123', workspaceName: 'Second Chance', teamCount: 2 });
      const req = JSON.parse((await call('GET', '/api/access-requests', adminToken)).payload).find((r: any) => r.email === reEmail);
      expect((await call('POST', `/api/access-requests/${req.id}/reject`, adminToken)).statusCode).toBe(200);
      const res = await call('POST', `/api/access-requests/${req.id}/approve`, adminToken, {});
      expect(res.statusCode).toBe(200);
      const { user, workspace } = JSON.parse(res.payload);
      expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: reEmail, password: 'password123' } })).statusCode).toBe(200);
      await call('DELETE', `/api/users/${user.id}`, adminToken);
      await call('DELETE', `/api/workspaces/${workspace.id}`, adminToken);
    });

    it('rejecting a request closes it without creating anything', async () => {
      await call('POST', '/api/access-requests', undefined, { email: 'nope@company.internal', password: 'password123', workspaceName: 'Nope', teamCount: 2 });
      const list = JSON.parse((await call('GET', '/api/access-requests', adminToken)).payload);
      const req = list.find((r: any) => r.email === 'nope@company.internal');
      expect((await call('POST', `/api/access-requests/${req.id}/reject`, adminToken)).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'nope@company.internal', password: 'password123' } })).statusCode).toBe(401);
    });

    it('cleans up', async () => {
      await call('DELETE', `/api/users/${memberId}`, adminToken);
      await call('DELETE', `/api/users/${subId}`, adminToken);
      await call('DELETE', `/api/workspaces/${wsId}`, adminToken);
    });
  });
  describe('Rate limiting', () => {
    const post = (url: string, payload: any, remoteAddress: string) =>
      app.inject({ method: 'POST', url, payload, remoteAddress });

    it('blocks repeated account requests for the same email', async () => {
      const payload = { email: 'spam@company.internal', password: 'password123', workspaceName: 'Spam', teamCount: 2 };
      expect((await post('/api/access-requests', payload, '10.9.0.1')).statusCode).toBe(200);
      expect((await post('/api/access-requests', payload, '10.9.0.1')).statusCode).toBe(409);
      expect((await post('/api/access-requests', payload, '10.9.0.1')).statusCode).toBe(409);
      // Fourth attempt within the hour is refused outright, even from another address
      const blocked = await post('/api/access-requests', payload, '10.9.0.2');
      expect(blocked.statusCode).toBe(429);
      expect(blocked.headers['retry-after']).toBeDefined();

      const list = JSON.parse(
        (await app.inject({ method: 'GET', url: '/api/access-requests', headers: { authorization: `Bearer ${adminToken}` } })).payload
      );
      const req = list.find((r: any) => r.email === 'spam@company.internal');
      await app.inject({ method: 'POST', url: `/api/access-requests/${req.id}/reject`, headers: { authorization: `Bearer ${adminToken}` } });
    });

    it('blocks one address sending many account requests with different emails', async () => {
      let last = 0;
      for (let i = 0; i < 11; i++) {
        // Invalid on purpose: nothing is stored, but every attempt counts
        last = (await post('/api/access-requests', { email: `flood${i}@company.internal`, password: 'x', workspaceName: 'F', teamCount: 1 }, '10.9.0.3')).statusCode;
      }
      expect(last).toBe(429);
    });

    it('a rejected email cannot ask again straight away', async () => {
      const res = await post(
        '/api/access-requests',
        { email: 'nope@company.internal', password: 'password123', workspaceName: 'Again', teamCount: 2 },
        '10.9.0.4'
      );
      expect(res.statusCode).toBe(429);
    });

    it('blocks password guessing against one account', async () => {
      let last = 0;
      for (let i = 0; i < 9; i++) {
        last = (await post('/api/auth/login', { email: 'victim@company.internal', password: `guess-${i}` }, '10.9.0.5')).statusCode;
      }
      expect(last).toBe(429);
      // Other accounts and other addresses are unaffected
      expect((await post('/api/auth/login', { email: 'other@company.internal', password: 'x' }, '10.9.0.5')).statusCode).toBe(401);
      expect((await post('/api/auth/login', { email: 'victim@company.internal', password: 'x' }, '10.9.0.6')).statusCode).toBe(401);
    });
  });
});
