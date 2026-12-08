import { describe, it, expect } from 'vitest';
import { useAppStore } from './useAppStore.js';

describe('Client Zustand Store', () => {
  it('opens and closes tabs properly', () => {
    const store = useAppStore.getState();

    expect(store.tabs.length).toBeGreaterThan(0);

    store.openTab({ name: 'Custom User Request', method: 'POST', url: 'https://example.com/api' });
    const currentTabs = useAppStore.getState().tabs;
    expect(currentTabs.some((t) => t.name === 'Custom User Request')).toBe(true);

    const targetTab = currentTabs.find((t) => t.name === 'Custom User Request')!;
    store.closeTab(targetTab.id);

    const remainingTabs = useAppStore.getState().tabs;
    expect(remainingTabs.some((t) => t.id === targetTab.id)).toBe(false);
  });

  it('updates active request method and URL', () => {
    const store = useAppStore.getState();
    store.updateActiveRequest((prev) => ({
      ...prev,
      method: 'DELETE',
      url: 'https://httpbin.org/delete',
    }));

    const activeTab = useAppStore.getState().tabs.find((t) => t.id === useAppStore.getState().activeTabId);
    expect(activeTab?.request.method).toBe('DELETE');
    expect(activeTab?.request.url).toBe('https://httpbin.org/delete');
  });

  it('prevents sendRequest when URL is empty or whitespace', async () => {
    const store = useAppStore.getState();
    store.updateActiveRequest((prev) => ({
      ...prev,
      url: '   ',
    }));

    await store.sendRequest();

    const activeTab = useAppStore.getState().tabs.find((t) => t.id === useAppStore.getState().activeTabId);
    expect(activeTab?.isLoading).toBe(false);
    expect(activeTab?.response).toBeUndefined();
  });

  it('manages serverUrl and cloud settings state', () => {
    const store = useAppStore.getState();
    store.setServerUrl('https://api.mycompany.com/');
    expect(useAppStore.getState().serverUrl).toBe('https://api.mycompany.com');

    store.setLoginModalOpen(true);
    expect(useAppStore.getState().isLoginModalOpen).toBe(true);

    store.setTeamModalOpen(true);
    expect(useAppStore.getState().isTeamModalOpen).toBe(true);

    store.setCloudSettingsOpen(true);
    expect(useAppStore.getState().isCloudSettingsOpen).toBe(true);
  });

  it('handles logoutAction cleanly', () => {
    const store = useAppStore.getState();
    // Simulate active session
    useAppStore.setState({
      currentUser: {
        id: 'usr-1',
        email: 'admin@company.com',
        name: 'Admin',
        role: 'admin',
        isActive: true,
        createdAt: '2026-01-01',
      },
      authToken: 'mock-jwt-token',
    });

    expect(useAppStore.getState().currentUser).not.toBeNull();
    store.logoutAction();
    expect(useAppStore.getState().currentUser).toBeNull();
    expect(useAppStore.getState().authToken).toBeNull();
  });

  it('manages closeTabs and resets to a blank tab when all tabs are closed', () => {
    const store = useAppStore.getState();

    // Open two new distinct tabs
    store.openTab({ name: 'Tab A', method: 'GET', url: 'https://example.com/a' }, 'tab-test-a');
    store.openTab({ name: 'Tab B', method: 'POST', url: 'https://example.com/b' }, 'tab-test-b');

    const currentTabs = useAppStore.getState().tabs;
    const tabA = currentTabs.find((t) => t.name === 'Tab A')!;
    const tabB = currentTabs.find((t) => t.name === 'Tab B')!;
    expect(tabA).toBeDefined();
    expect(tabB).toBeDefined();

    // Close only tabA
    store.closeTabs([tabA.id]);
    let afterClosingA = useAppStore.getState().tabs;
    expect(afterClosingA.some((t) => t.id === tabA.id)).toBe(false);
    expect(afterClosingA.some((t) => t.id === tabB.id)).toBe(true);

    // Close all remaining tabs
    const remainingIds = afterClosingA.map((t) => t.id);
    store.closeTabs(remainingIds);

    const afterClosingAll = useAppStore.getState().tabs;
    expect(afterClosingAll.length).toBe(1);
    expect(afterClosingAll[0].id).toBe(useAppStore.getState().activeTabId);
    expect(afterClosingAll[0].isDirty).toBe(false);
  });

  it('duplicates tab properly with (Copy) name and marked as dirty', () => {
    const store = useAppStore.getState();
    store.openTab({ name: 'Original Query', method: 'GET', url: 'https://example.com/query' });

    const sourceTab = useAppStore.getState().tabs.find((t) => t.name === 'Original Query')!;
    expect(sourceTab).toBeDefined();

    store.duplicateTab(sourceTab.id);

    const updatedTabs = useAppStore.getState().tabs;
    const duplicate = updatedTabs.find((t) => t.name === 'Original Query (Copy)');
    expect(duplicate).toBeDefined();
    expect(duplicate?.isDirty).toBe(true);
    expect(duplicate?.request.url).toBe('https://example.com/query');
    expect(useAppStore.getState().activeTabId).toBe(duplicate?.id);
  });

  it('manages closeUnsavedPreference setting', () => {
    const store = useAppStore.getState();

    store.setCloseUnsavedPreference('save');
    expect(useAppStore.getState().closeUnsavedPreference).toBe('save');

    store.setCloseUnsavedPreference('discard');
    expect(useAppStore.getState().closeUnsavedPreference).toBe('discard');

    store.setCloseUnsavedPreference('ask');
    expect(useAppStore.getState().closeUnsavedPreference).toBe('ask');
  });

  it('correctly resolves and enforces user permissions (add, edit, delete)', async () => {
    const store = useAppStore.getState();

    // 1. Viewer role has all false by default
    useAppStore.setState({
      currentUser: {
        id: 'usr-viewer',
        email: 'viewer@company.com',
        name: 'Viewer User',
        role: 'viewer',
        isActive: true,
        createdAt: '2026-01-01',
      },
    });

    const viewerPerms = useAppStore.getState().getUserPermissions();
    expect(viewerPerms.canAdd).toBe(false);
    expect(viewerPerms.canEdit).toBe(false);
    expect(viewerPerms.canDelete).toBe(false);

    // 2. Custom permissions overrides role defaults
    useAppStore.setState({
      currentUser: {
        id: 'usr-custom',
        email: 'custom@company.com',
        name: 'Custom User',
        role: 'editor',
        isActive: true,
        createdAt: '2026-01-01',
        permissions: { canAdd: true, canEdit: true, canDelete: false } as any,
      },
    });

    const customPerms = useAppStore.getState().getUserPermissions();
    expect(customPerms.canAdd).toBe(true);
    expect(customPerms.canEdit).toBe(true);
    expect(customPerms.canDelete).toBe(false);

    // Attempting delete when canDelete is false is blocked
    const initialCols = [
      { id: 'col-protected', workspaceId: 'ws-default', name: 'Protected Col', folders: [], requests: [] },
    ];
    useAppStore.setState({ collections: initialCols as any });
    await store.deleteCollection('col-protected');
    expect(useAppStore.getState().collections.some((c) => c.id === 'col-protected')).toBe(true);
  });

  it('manages collection settings tab and collection-level configurations', async () => {
    const store = useAppStore.getState();

    const testCol = {
      id: 'col-settings-test',
      workspaceId: 'ws-default-company',
      name: 'E-Commerce API',
      description: 'API for orders and payments',
      auth: { type: 'bearer' as const, bearer: { token: 'secret-token-123' } },
      preScript: 'pm.collectionVariables.set("base_path", "/api/v2");',
      postScript: 'pm.test("Status is 200", () => { pm.response.to.have.status(200); });',
      collectionVariables: [
        { id: 'var-1', key: 'base_url', value: 'https://api.shop.com', isEnabled: true },
      ],
      sortOrder: 0,
      folders: [],
      requests: [],
    };

    useAppStore.setState({
      collections: [testCol],
    });

    // Open collection settings tab
    store.openCollectionTab('col-settings-test');

    const tabsAfter = useAppStore.getState().tabs;
    const colTab = tabsAfter.find((t) => t.type === 'collection' && t.collectionId === 'col-settings-test');
    expect(colTab).toBeDefined();
    expect(colTab?.name).toBe('E-Commerce API');
    expect(useAppStore.getState().activeTabId).toBe(colTab?.id);

    // Opening it again switches to existing tab without duplicate
    store.openCollectionTab('col-settings-test');
    const tabsCount = useAppStore.getState().tabs.filter((t) => t.type === 'collection' && t.collectionId === 'col-settings-test').length;
    expect(tabsCount).toBe(1);
  });
});

