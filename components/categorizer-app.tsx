"use client";

import * as React from "react";
import {
  ArrowRight,
  ChevronDown,
  Loader2,
  Plus,
  Sparkles,
  Tags,
  Upload,
  X
} from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type SessionSummary = {
  id: string;
  name: string;
  totalItems: number;
  taggedItems: number;
  tagCount: number;
  createdAt: string;
  updatedAt: string;
};

type Tag = {
  id: string;
  sessionId: string;
  name: string;
  itemCount: number;
  createdAt: string;
};

type Item = {
  id: string;
  sessionId: string;
  content: string;
  position: number;
  tagId: string | null;
  tagName: string | null;
  createdAt: string;
  updatedAt: string;
};

type Suggestion = {
  label: string;
  reason?: string;
};

type SuggestionState = {
  status: "loading" | "ready" | "error";
  suggestions: Suggestion[];
  message?: string;
  unavailable?: boolean;
};

type SubcategoryRun = {
  id: string;
  threshold: number;
  createdAt: string;
  clusters: Array<{
    id: string;
    name: string;
    position: number;
    items: Item[];
  }>;
};

type Mode = "classify" | "view";

const CLASSIFY_LIMIT = 80;
const UNCATEGORIZED_ID = "uncategorized";

export function CategorizerApp() {
  const [sessions, setSessions] = React.useState<SessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(
    null
  );
  const [mode, setMode] = React.useState<Mode>("classify");
  const [tags, setTags] = React.useState<Tag[]>([]);
  const [items, setItems] = React.useState<Item[]>([]);
  const [viewItems, setViewItems] = React.useState<Item[]>([]);
  const [itemsTotal, setItemsTotal] = React.useState(0);
  const [hasMoreItems, setHasMoreItems] = React.useState(false);
  const [loadingItems, setLoadingItems] = React.useState(false);
  const [loadingView, setLoadingView] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<
    Record<string, SuggestionState>
  >({});
  const [selectedCategoryId, setSelectedCategoryId] =
    React.useState(UNCATEGORIZED_ID);
  const [threshold, setThreshold] = React.useState(0.45);
  const [subcategories, setSubcategories] =
    React.useState<SubcategoryRun | null>(null);
  const [subcategorizingId, setSubcategorizingId] = React.useState<
    string | null
  >(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [classifyIndex, setClassifyIndex] = React.useState(0);
  const [showSubcategories, setShowSubcategories] = React.useState(true);

  const activeSession =
    sessions.find((session) => session.id === activeSessionId) ?? null;

  const refreshSessions = React.useCallback(
    async (preferredSessionId?: string) => {
      const data = await requestJson<{ sessions: SessionSummary[] }>(
        "/api/sessions"
      );
      setSessions(data.sessions);
      setActiveSessionId((current) => {
        if (preferredSessionId) {
          return preferredSessionId;
        }
        if (current && data.sessions.some((session) => session.id === current)) {
          return current;
        }
        return data.sessions[0]?.id ?? null;
      });
    },
    []
  );

  const loadTags = React.useCallback(async (sessionId: string) => {
    const data = await requestJson<{ tags: Tag[] }>(
      `/api/sessions/${sessionId}/tags`
    );
    setTags(data.tags);
  }, []);

  const loadItems = React.useCallback(
    async (sessionId: string, offset = 0, append = false) => {
      setLoadingItems(true);
      try {
        const data = await requestJson<{
          items: Item[];
          total: number;
          hasMore: boolean;
        }>(
          `/api/sessions/${sessionId}/items?limit=${CLASSIFY_LIMIT}&offset=${offset}`
        );
        setItems((current) => (append ? [...current, ...data.items] : data.items));
        setItemsTotal(data.total);
        setHasMoreItems(data.hasMore);
      } finally {
        setLoadingItems(false);
      }
    },
    []
  );

  const loadViewItems = React.useCallback(async (sessionId: string) => {
    setLoadingView(true);
    try {
      const data = await requestJson<{ items: Item[] }>(
        `/api/sessions/${sessionId}/items?limit=10000`
      );
      setViewItems(data.items);
    } finally {
      setLoadingView(false);
    }
  }, []);

  const loadSubcategories = React.useCallback(
    async (sessionId: string, categoryId: string) => {
      const data = await requestJson<{ run: SubcategoryRun | null }>(
        `/api/subcategories?sessionId=${encodeURIComponent(
          sessionId
        )}&tagId=${encodeURIComponent(categoryId)}`
      );
      setSubcategories(data.run);
      if (data.run) {
        setThreshold(Number(data.run.threshold));
      }
    },
    []
  );

  React.useEffect(() => {
    refreshSessions().catch((error) => setNotice(error.message));
  }, [refreshSessions]);

  React.useEffect(() => {
    if (!activeSessionId) {
      setTags([]);
      setItems([]);
      setViewItems([]);
      setSubcategories(null);
      return;
    }

    setClassifyIndex(0);
    setSuggestions({});
    setSelectedCategoryId(UNCATEGORIZED_ID);
    setSubcategories(null);
    Promise.all([loadTags(activeSessionId), loadItems(activeSessionId)]).catch(
      (error) => setNotice(error.message)
    );
  }, [activeSessionId, loadItems, loadTags]);

  React.useEffect(() => {
    if (!activeSessionId || mode !== "view") {
      return;
    }

    Promise.all([
      loadTags(activeSessionId),
      loadViewItems(activeSessionId),
      loadSubcategories(activeSessionId, selectedCategoryId)
    ]).catch((error) => setNotice(error.message));
  }, [
    activeSessionId,
    loadSubcategories,
    loadTags,
    loadViewItems,
    mode,
    selectedCategoryId
  ]);

  React.useEffect(() => {
    if (items.length === 0) {
      setClassifyIndex(0);
      return;
    }
    setClassifyIndex((current) => Math.min(current, items.length - 1));
  }, [items.length]);

  const assignTag = React.useCallback(
    async (itemId: string, tagId: string | null) => {
      const data = await requestJson<{ item: Item }>(`/api/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ tagId })
      });
      setItems((current) =>
        current.map((item) => (item.id === itemId ? data.item : item))
      );
      setViewItems((current) =>
        current.map((item) => (item.id === itemId ? data.item : item))
      );
      if (activeSessionId) {
        await Promise.all([loadTags(activeSessionId), refreshSessions()]);
      }
    },
    [activeSessionId, loadTags, refreshSessions]
  );

  const createTag = React.useCallback(
    async (name: string) => {
      if (!activeSessionId) {
        return null;
      }
      const data = await requestJson<{ tag: Tag }>(
        `/api/sessions/${activeSessionId}/tags`,
        {
          method: "POST",
          body: JSON.stringify({ name })
        }
      );
      setTags((current) => {
        if (current.some((tag) => tag.id === data.tag.id)) {
          return current;
        }
        return [...current, data.tag];
      });
      await refreshSessions();
      return data.tag;
    },
    [activeSessionId, refreshSessions]
  );

  const createTagAndAssign = React.useCallback(
    async (name: string, itemId: string) => {
      const tag = await createTag(name);
      if (tag) {
        await assignTag(itemId, tag.id);
      }
    },
    [assignTag, createTag]
  );

  const requestSuggestion = React.useCallback(
    async (itemId: string) => {
      if (!activeSessionId) {
        return;
      }

      setSuggestions((current) => {
        if (current[itemId]) {
          return current;
        }
        return {
          ...current,
          [itemId]: { status: "loading", suggestions: [] }
        };
      });

      try {
        const data = await requestJson<{
          suggestions: Suggestion[];
          unavailable?: boolean;
        }>("/api/suggestions", {
          method: "POST",
          body: JSON.stringify({ sessionId: activeSessionId, itemId })
        });
        setSuggestions((current) => ({
          ...current,
          [itemId]: {
            status: "ready",
            suggestions: data.suggestions,
            unavailable: data.unavailable
          }
        }));
      } catch (error) {
        setSuggestions((current) => ({
          ...current,
          [itemId]: {
            status: "error",
            suggestions: [],
            message: error instanceof Error ? error.message : "Suggestion failed."
          }
        }));
      }
    },
    [activeSessionId]
  );

  const applySuggestion = React.useCallback(
    async (itemId: string, label: string) => {
      const existing = tags.find(
        (tag) => tag.name.toLowerCase() === label.trim().toLowerCase()
      );
      if (existing) {
        await assignTag(itemId, existing.id);
        return;
      }
      await createTagAndAssign(label, itemId);
    },
    [assignTag, createTagAndAssign, tags]
  );

  const subcategorizeFor = React.useCallback(
    async (categoryId: string) => {
      if (!activeSessionId) {
        return;
      }

      setSelectedCategoryId(categoryId);
      setSubcategorizingId(categoryId);
      setNotice(null);
      try {
        const data = await requestJson<{ run: SubcategoryRun }>(
          "/api/subcategories",
          {
            method: "POST",
            body: JSON.stringify({
              sessionId: activeSessionId,
              tagId: categoryId,
              threshold
            })
          }
        );
        setSubcategories(data.run);
        setShowSubcategories(true);
      } catch (error) {
        setNotice(
          error instanceof Error ? error.message : "Subcategorization failed."
        );
      } finally {
        setSubcategorizingId(null);
      }
    },
    [activeSessionId, threshold]
  );

  const loadMore = React.useCallback(() => {
    if (!activeSessionId || loadingItems) {
      return;
    }
    loadItems(activeSessionId, items.length, true).catch((error) =>
      setNotice(error.message)
    );
  }, [activeSessionId, items.length, loadItems, loadingItems]);

  const deleteActiveSession = React.useCallback(async () => {
    if (!activeSession) {
      return;
    }

    const confirmed = window.confirm(
      `Delete "${activeSession.name}"?\n\nThis removes every item, tag, and subcategory saved in this set.`
    );
    if (!confirmed) {
      return;
    }

    setNotice(null);
    try {
      await requestJson<{ deletedSessionId: string }>(
        `/api/sessions/${activeSession.id}`,
        { method: "DELETE" }
      );
      setActiveSessionId(null);
      setMode("classify");
      setTags([]);
      setItems([]);
      setViewItems([]);
      setItemsTotal(0);
      setHasMoreItems(false);
      setSuggestions({});
      setSelectedCategoryId(UNCATEGORIZED_ID);
      setSubcategories(null);
      setClassifyIndex(0);
      await refreshSessions();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to delete set.");
    }
  }, [activeSession, refreshSessions]);

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground">
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center">
        {notice ? (
          <div className="mb-5 flex w-full items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-red-100">
            <span className="min-w-0 break-words">{notice}</span>
            <button
              className="ml-4 text-red-100/70 hover:text-red-100"
              onClick={() => setNotice(null)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        <header className="mb-8 w-full space-y-3">
          <div className="flex flex-col gap-3 sm:relative sm:min-h-10 sm:block">
            <div className="text-center text-xs uppercase tracking-[0.18em] text-muted-foreground sm:absolute sm:left-0 sm:top-2">
              Scroll Anything
            </div>

            <nav
              className="flex items-center justify-center gap-2"
              aria-label="workspace"
            >
              <Button
                type="button"
                variant={mode === "classify" ? "default" : "ghost"}
                size="lg"
                disabled={!activeSession}
                onClick={() => setMode("classify")}
              >
                classify
              </Button>
              <Button
                type="button"
                variant={mode === "view" ? "default" : "ghost"}
                size="lg"
                disabled={!activeSession}
                onClick={() => setMode("view")}
              >
                view
              </Button>
            </nav>

            {sessions.length > 0 ? (
              <select
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-ring sm:absolute sm:right-0 sm:top-0 sm:w-44"
                value={activeSessionId ?? ""}
                onChange={(event) => setActiveSessionId(event.target.value)}
                aria-label="session"
              >
                {sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {activeSession ? (
            <div className="text-center">
              <h1 className="break-words text-2xl font-semibold tracking-tight">
                {activeSession.name}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {activeSession.taggedItems} / {activeSession.totalItems} tagged
                {activeSession.tagCount > 0
                  ? `, ${activeSession.tagCount} tags`
                  : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a href={`/api/sessions/${activeSession.id}/export`}>
                    export json
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={deleteActiveSession}
                >
                  delete set
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-center text-sm text-muted-foreground">
              import a set to begin
            </p>
          )}
        </header>

        <details
          className="mb-7 w-full rounded-lg border border-border"
          open={!activeSession}
        >
          <summary className="cursor-pointer list-none px-4 py-3 text-sm text-muted-foreground hover:text-foreground">
            new set
          </summary>
          <div className="border-t border-border p-4">
            <ImportPanel
              onCreated={async (sessionId) => {
                await refreshSessions(sessionId);
                setMode("classify");
              }}
            />
          </div>
        </details>

        {activeSession ? (
          mode === "classify" ? (
            <ClassifyView
              activeIndex={classifyIndex}
              activeSessionId={activeSession.id}
              applySuggestion={applySuggestion}
              assignTag={assignTag}
              createTagAndAssign={createTagAndAssign}
              hasMoreItems={hasMoreItems}
              items={items}
              itemsTotal={itemsTotal}
              loadMore={loadMore}
              loadingItems={loadingItems}
              requestSuggestion={requestSuggestion}
              setActiveIndex={setClassifyIndex}
              suggestions={suggestions}
              tags={tags}
            />
          ) : (
            <CategoryView
              activeSession={activeSession}
              createTag={createTag}
              items={viewItems}
              loadingView={loadingView}
              selectedCategoryId={selectedCategoryId}
              setShowSubcategories={setShowSubcategories}
              setThreshold={setThreshold}
              showSubcategories={showSubcategories}
              subcategories={subcategories}
              subcategorizeFor={subcategorizeFor}
              subcategorizingId={subcategorizingId}
              tags={tags}
              threshold={threshold}
            />
          )
        ) : (
          <EmptyState />
        )}
      </div>
    </main>
  );
}

function ImportPanel({
  onCreated
}: {
  onCreated: (sessionId: string) => Promise<void>;
}) {
  const [name, setName] = React.useState("");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await requestJson<{ session: SessionSummary }>(
        "/api/sessions",
        {
          method: "POST",
          body: JSON.stringify({ name, text })
        }
      );
      setName("");
      setText("");
      await onCreated(data.session.id);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Unable to import file."
      );
    } finally {
      setBusy(false);
    }
  }

  async function readFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const contents = await file.text();
    setText(contents);
    setName((current) => current || file.name.replace(/\.[^.]+$/, ""));
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <Input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="set name"
      />
      <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground">
        <Upload className="h-4 w-4" />
        <span className="truncate">choose .txt</span>
        <input
          className="sr-only"
          type="file"
          accept=".txt,text/plain"
          onChange={readFile}
        />
      </label>
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="or paste one item per line"
        rows={5}
      />
      {error ? <p className="text-xs text-red-200">{error}</p> : null}
      <Button className="w-full" disabled={busy || !text.trim()}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        create session
      </Button>
    </form>
  );
}

function EmptyState() {
  return (
    <div className="grid w-full gap-6 py-8 sm:grid-cols-[0.8fr_1fr] sm:items-center">
      <Image
        src="https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=900&q=80"
        alt=""
        width={900}
        height={600}
        sizes="(min-width: 640px) 260px, 100vw"
        className="h-52 w-full rounded-lg object-cover grayscale opacity-65"
      />
      <div className="space-y-3">
        <h2 className="text-balance text-3xl font-semibold tracking-tight">
          one line, one thing.
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          import a text file, create tags as you go, and review the finished
          groups without leaving the set.
        </p>
      </div>
    </div>
  );
}

function ClassifyView({
  activeIndex,
  activeSessionId,
  applySuggestion,
  assignTag,
  createTagAndAssign,
  hasMoreItems,
  items,
  itemsTotal,
  loadMore,
  loadingItems,
  requestSuggestion,
  setActiveIndex,
  suggestions,
  tags
}: {
  activeIndex: number;
  activeSessionId: string;
  applySuggestion: (itemId: string, label: string) => Promise<void>;
  assignTag: (itemId: string, tagId: string | null) => Promise<void>;
  createTagAndAssign: (name: string, itemId: string) => Promise<void>;
  hasMoreItems: boolean;
  items: Item[];
  itemsTotal: number;
  loadMore: () => void;
  loadingItems: boolean;
  requestSuggestion: (itemId: string) => void;
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>;
  suggestions: Record<string, SuggestionState>;
  tags: Tag[];
}) {
  const [categorySearch, setCategorySearch] = React.useState("");
  const [pendingAdvance, setPendingAdvance] = React.useState(false);
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const activeItem = items[activeIndex] ?? null;
  const canGoBack = activeIndex > 0;
  const canGoForward =
    activeIndex < items.length - 1 || (hasMoreItems && !loadingItems);
  const filteredTags = categorySearch
    ? tags.filter((tag) =>
        tag.name.toLowerCase().includes(categorySearch.toLowerCase())
      )
    : tags;

  React.useEffect(() => {
    if (items.length === 0) {
      setActiveIndex(0);
      return;
    }
    setActiveIndex((current) => Math.min(current, items.length - 1));
  }, [items.length, setActiveIndex]);

  React.useEffect(() => {
    if (!pendingAdvance) {
      return;
    }
    if (activeIndex < items.length - 1) {
      setActiveIndex((current) => current + 1);
      setPendingAdvance(false);
      return;
    }
    if (!hasMoreItems && !loadingItems) {
      setPendingAdvance(false);
    }
  }, [
    activeIndex,
    hasMoreItems,
    items.length,
    loadingItems,
    pendingAdvance,
    setActiveIndex
  ]);

  React.useEffect(() => {
    function handleKeydown(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }
      if (
        event.key.length === 1 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        setCategorySearch((current) => current + event.key);
        setTimeout(() => searchRef.current?.focus(), 0);
      }
      if (event.key === "Escape") {
        setCategorySearch("");
        searchRef.current?.blur();
      }
    }

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, []);

  const advance = React.useCallback(() => {
    if (activeIndex < items.length - 1) {
      setActiveIndex((current) => current + 1);
      return;
    }
    if (hasMoreItems && !loadingItems) {
      setPendingAdvance(true);
      loadMore();
    }
  }, [
    activeIndex,
    hasMoreItems,
    items.length,
    loadMore,
    loadingItems,
    setActiveIndex
  ]);

  return (
    <section className="w-full">
      <div className="mb-4 flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {activeItem
            ? `${activeIndex + 1} / ${itemsTotal}`
            : `0 / ${itemsTotal}`}
        </span>
        {loadingItems ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            loading
          </span>
        ) : null}
      </div>

      <div className="min-h-[420px]">
        {activeItem ? (
          <ItemCard
            key={activeItem.id}
            activeSessionId={activeSessionId}
            applySuggestion={applySuggestion}
            assignTag={assignTag}
            categorySearch={categorySearch}
            createTagAndAssign={createTagAndAssign}
            item={activeItem}
            onAssigned={advance}
            requestSuggestion={requestSuggestion}
            searchRef={searchRef}
            setCategorySearch={setCategorySearch}
            suggestionState={suggestions[activeItem.id]}
            tags={filteredTags}
            totalTagCount={tags.length}
          />
        ) : (
          <div className="rounded-lg border border-border px-4 py-12 text-center text-sm text-muted-foreground">
            no items in this session.
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={!canGoBack}
          onClick={() => setActiveIndex((current) => Math.max(0, current - 1))}
        >
          previous
        </Button>
        <div className="text-xs text-muted-foreground">{items.length} loaded</div>
        <Button
          type="button"
          variant="outline"
          disabled={!canGoForward}
          onClick={advance}
        >
          next
          {pendingAdvance || loadingItems ? (
            <Loader2 className="ml-2 h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight className="ml-2 h-4 w-4" />
          )}
        </Button>
      </div>
    </section>
  );
}

function ItemCard({
  activeSessionId,
  applySuggestion,
  assignTag,
  categorySearch,
  createTagAndAssign,
  item,
  onAssigned,
  requestSuggestion,
  searchRef,
  setCategorySearch,
  suggestionState,
  tags,
  totalTagCount
}: {
  activeSessionId: string;
  applySuggestion: (itemId: string, label: string) => Promise<void>;
  assignTag: (itemId: string, tagId: string | null) => Promise<void>;
  categorySearch: string;
  createTagAndAssign: (name: string, itemId: string) => Promise<void>;
  item: Item;
  onAssigned: () => void;
  requestSuggestion: (itemId: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  setCategorySearch: (value: string) => void;
  suggestionState?: SuggestionState;
  tags: Tag[];
  totalTagCount: number;
}) {
  const [newTag, setNewTag] = React.useState("");
  const [showNewTag, setShowNewTag] = React.useState(false);
  const [busyLabel, setBusyLabel] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!suggestionState) {
      requestSuggestion(item.id);
    }
  }, [activeSessionId, item.id, requestSuggestion, suggestionState]);

  async function submitTag(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = newTag.trim();
    if (!label) {
      return;
    }
    setBusyLabel(label);
    try {
      await createTagAndAssign(label, item.id);
      setNewTag("");
      setShowNewTag(false);
      onAssigned();
    } finally {
      setBusyLabel(null);
    }
  }

  async function chooseTag(tagId: string | null, label: string) {
    setBusyLabel(label);
    try {
      await assignTag(item.id, tagId);
      if (tagId) {
        onAssigned();
      }
    } finally {
      setBusyLabel(null);
    }
  }

  async function chooseSuggestion(label: string) {
    setBusyLabel(label);
    try {
      await applySuggestion(item.id, label);
      onAssigned();
    } finally {
      setBusyLabel(null);
    }
  }

  return (
    <article className="rounded-lg border border-border p-6">
      <div className="relative mb-6 flex min-h-[180px] items-center justify-center pb-10">
        <div className="absolute left-0 top-0 text-xs text-muted-foreground">
          item {item.position + 1}
        </div>
        {item.tagName ? (
          <div className="absolute right-0 top-0 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground">
            {item.tagName}
          </div>
        ) : null}
        <p className="whitespace-pre-wrap break-words text-center text-xl leading-8 tracking-tight">
          {item.content}
        </p>
      </div>

      <div className="space-y-5">
        <section className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5" />
            <span>suggested</span>
          </div>
          <div className="flex min-h-8 flex-wrap items-center gap-2">
            {suggestionState?.status === "loading" ? (
              <span className="text-xs text-muted-foreground">thinking...</span>
            ) : null}
            {suggestionState?.status === "ready" &&
            suggestionState.suggestions.length > 0
              ? suggestionState.suggestions.map((suggestion) => (
                  <Button
                    key={suggestion.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyLabel === suggestion.label}
                    onClick={() => chooseSuggestion(suggestion.label)}
                    title={suggestion.reason}
                  >
                    {busyLabel === suggestion.label ? (
                      <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    {suggestion.label}
                  </Button>
                ))
              : null}
            {suggestionState?.status === "ready" &&
            suggestionState.suggestions.length === 0 ? (
              <span className="text-xs text-muted-foreground/60">none</span>
            ) : null}
            {suggestionState?.status === "error" ? (
              <span className="break-words text-xs text-red-200">
                {suggestionState.message}
              </span>
            ) : null}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Tags className="h-3.5 w-3.5" />
            <span>tags</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              ref={searchRef}
              value={categorySearch}
              onChange={(event) => setCategorySearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setCategorySearch("");
                  searchRef.current?.blur();
                }
              }}
              placeholder="search tags..."
              className="min-w-40 flex-1"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setShowNewTag((current) => !current)}
              title="new tag"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          {showNewTag ? (
            <form className="flex gap-2" onSubmit={submitTag}>
              <Input
                value={newTag}
                onChange={(event) => setNewTag(event.target.value)}
                placeholder="new tag name"
              />
              <Button disabled={!newTag.trim() || Boolean(busyLabel)}>
                add
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setShowNewTag(false);
                  setNewTag("");
                }}
              >
                cancel
              </Button>
            </form>
          ) : null}

          {totalTagCount > 0 ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {tags.map((tag) => (
                <Button
                  key={tag.id}
                  type="button"
                  variant={item.tagId === tag.id ? "default" : "outline"}
                  disabled={busyLabel === tag.name}
                  className="truncate"
                  onClick={() => chooseTag(tag.id, tag.name)}
                >
                  {busyLabel === tag.name ? (
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  {tag.name}
                </Button>
              ))}
              {tags.length === 0 ? (
                <div className="col-span-full py-3 text-sm text-muted-foreground">
                  no matching tags
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              create the first tag for this set.
            </p>
          )}

          {item.tagId ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => chooseTag(null, "clear")}
            >
              clear tag
            </Button>
          ) : null}
        </section>
      </div>
    </article>
  );
}

function CategoryView({
  activeSession,
  createTag,
  items,
  loadingView,
  selectedCategoryId,
  setShowSubcategories,
  setThreshold,
  showSubcategories,
  subcategories,
  subcategorizeFor,
  subcategorizingId,
  tags,
  threshold
}: {
  activeSession: SessionSummary;
  createTag: (name: string) => Promise<Tag | null>;
  items: Item[];
  loadingView: boolean;
  selectedCategoryId: string;
  setShowSubcategories: (show: boolean) => void;
  setThreshold: (threshold: number) => void;
  showSubcategories: boolean;
  subcategories: SubcategoryRun | null;
  subcategorizeFor: (categoryId: string) => void;
  subcategorizingId: string | null;
  tags: Tag[];
  threshold: number;
}) {
  const [openGroups, setOpenGroups] = React.useState<Set<string>>(new Set());
  const [showNewCategory, setShowNewCategory] = React.useState(false);
  const [newCategoryName, setNewCategoryName] = React.useState("");

  const groups = React.useMemo(() => {
    const uncategorizedItems = items.filter((item) => item.tagId === null);
    const taggedGroups = tags
      .map((tag) => ({
        id: tag.id,
        name: tag.name,
        items: items.filter((item) => item.tagId === tag.id)
      }))
      .sort((left, right) => right.items.length - left.items.length);

    return [
      {
        id: UNCATEGORIZED_ID,
        name: "uncategorized",
        items: uncategorizedItems
      },
      ...taggedGroups
    ];
  }, [items, tags]);

  React.useEffect(() => {
    setOpenGroups(new Set(groups.map((group) => group.id)));
  }, [activeSession.id, groups]);

  async function submitNewCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newCategoryName.trim();
    if (!name) {
      return;
    }
    const tag = await createTag(name);
    if (tag) {
      setNewCategoryName("");
      setShowNewCategory(false);
    }
  }

  const allCollapsed =
    groups.length > 0 && groups.every((group) => !openGroups.has(group.id));

  function toggleGroup(groupId: string) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  function setAllOpen(open: boolean) {
    setOpenGroups(open ? new Set(groups.map((group) => group.id)) : new Set());
  }

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-2">
          {showNewCategory ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={submitNewCategory}
            >
              <Input
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                placeholder="category name"
              />
              <Button type="submit" variant="secondary">
                add
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setShowNewCategory(false);
                  setNewCategoryName("");
                }}
              >
                cancel
              </Button>
            </form>
          ) : (
            <Button variant="outline" onClick={() => setShowNewCategory(true)}>
              + add category
            </Button>
          )}

          {groups.length > 0 ? (
            <Button variant="outline" onClick={() => setAllOpen(allCollapsed)}>
              {allCollapsed ? "expand all" : "collapse all"}
            </Button>
          ) : null}

          <Button
            variant="outline"
            onClick={() => setShowSubcategories(!showSubcategories)}
          >
            {showSubcategories ? "hide subcategories" : "show subcategories"}
          </Button>
        </div>

        <div className="w-full space-y-2 sm:w-64">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>embedding threshold</span>
            <span>{threshold.toFixed(2)}</span>
          </div>
          <Slider
            value={[threshold]}
            min={0}
            max={0.7}
            step={0.05}
            onValueChange={(value) => setThreshold(value[0] ?? 0.45)}
          />
        </div>
      </div>

      {loadingView ? (
        <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          loading
        </div>
      ) : null}

      <div className="space-y-4">
        {groups.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            no items categorized yet.
          </p>
        ) : (
          groups.map((group) => {
            const open = openGroups.has(group.id);
            const isSubcategorizing = subcategorizingId === group.id;
            const canShowSubcategories =
              showSubcategories &&
              selectedCategoryId === group.id &&
              subcategories &&
              subcategories.clusters.length > 0;

            return (
              <section key={group.id}>
                <div className="mb-1 flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => toggleGroup(group.id)}
                    aria-label={open ? "collapse group" : "expand group"}
                  >
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 transition-transform",
                        open ? "rotate-0" : "-rotate-90"
                      )}
                    />
                  </Button>
                  <button
                    className="min-w-0 flex-1 truncate text-left text-sm text-foreground/80 hover:text-foreground"
                    onClick={() => toggleGroup(group.id)}
                  >
                    {group.name.toLowerCase()} ({group.items.length})
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
                    disabled={group.items.length === 0 || isSubcategorizing}
                    onClick={() => subcategorizeFor(group.id)}
                  >
                    {isSubcategorizing ? "sub-categorizing" : "sub-categorize"}
                  </Button>
                </div>

                {isSubcategorizing ? (
                  <div className="ml-9 mb-2 text-xs text-muted-foreground">
                    sub-categorizing...
                  </div>
                ) : null}

                {open ? (
                  canShowSubcategories ? (
                    <div className="ml-9 space-y-3">
                      {subcategories.clusters.map((cluster) => (
                        <div key={cluster.id}>
                          <div className="mb-1 ml-2 text-xs text-muted-foreground">
                            {cluster.name} ({cluster.items.length})
                          </div>
                          <ItemList items={cluster.items} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="ml-9">
                      <ItemList items={group.items} />
                    </div>
                  )
                ) : null}
              </section>
            );
          })
        )}
      </div>
    </section>
  );
}

function ItemList({ items }: { items: Item[] }) {
  if (items.length === 0) {
    return (
      <p className="rounded-md border border-border/60 px-3 py-4 text-sm text-muted-foreground">
        no items
      </p>
    );
  }

  return (
    <ul className="space-y-1">
      {items.map((item) => (
        <li
          key={item.id}
          className="rounded-md px-2 py-1.5 text-sm text-foreground/80 hover:bg-muted/50"
        >
          <p className="whitespace-pre-wrap break-words">{item.content}</p>
        </li>
      ))}
    </ul>
  );
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error ?? "Request failed.");
  }
  return data as T;
}
