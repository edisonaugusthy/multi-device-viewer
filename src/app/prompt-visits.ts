export interface PromptVisit {
  id: string;
  tabs: Record<number, string>;
}

// A visit lasts while any of its viewers is open. Reloads and overlapping
// workspaces share it; closing the last viewer allows a new visit.
export function createPromptVisits(store: {
  read: () => Promise<PromptVisit | null>;
  write: (visit: PromptVisit | null) => Promise<void>;
}) {
  let current: PromptVisit | null | undefined;
  let queue = Promise.resolve();
  const update = (change: (visit: PromptVisit | null) => PromptVisit | null) => {
    const operation = queue.then(async () => {
      if (current === undefined) current = await store.read();
      const next = change(current);
      if (next !== current) {
        await store.write(next);
        current = next;
      }
      return next?.id ?? null;
    });
    queue = operation.then(() => {}, () => {});
    return operation;
  };
  return {
    enter: (tab: number, scope: string) => update(visit => {
      if (visit?.tabs[tab] === scope) return visit;
      const continuing = visit && (visit.tabs[tab] === undefined || Object.keys(visit.tabs).length > 1);
      return { id: continuing ? visit.id : crypto.randomUUID(), tabs: { ...visit?.tabs, [tab]: scope } };
    }),
    leave: (tab: number, nextScope?: string) => update(visit => {
      if (!visit || visit.tabs[tab] === undefined || visit.tabs[tab] === nextScope) return visit;
      const tabs = { ...visit.tabs };
      delete tabs[tab];
      return Object.keys(tabs).length ? { ...visit, tabs } : null;
    }),
  };
}
