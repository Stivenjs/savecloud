import { create } from "zustand";

export interface LibraryCollection {
  id: string;
  name: string;
  gameIds: string[];
}

interface PersistedLibraryOrg {
  favoriteIds: string[];
  collections: LibraryCollection[];
}

const STORAGE_KEY = "savecloud:library-organization";

const DEFAULT_COLLECTIONS: LibraryCollection[] = [
  { id: "playing", name: "En curso", gameIds: [] },
  { id: "completed", name: "Completados", gameIds: [] },
  { id: "coop", name: "Co-op", gameIds: [] },
];

function normalizeId(gameId: string): string {
  return gameId.trim().toLowerCase();
}

function readFromStorage(): PersistedLibraryOrg {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) {
      return { favoriteIds: [], collections: DEFAULT_COLLECTIONS };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedLibraryOrg>;
    const favoriteIds = Array.isArray(parsed.favoriteIds)
      ? Array.from(new Set(parsed.favoriteIds.map((id) => normalizeId(String(id))).filter(Boolean)))
      : [];
    const collections = Array.isArray(parsed.collections)
      ? parsed.collections
          .filter((c): c is LibraryCollection => Boolean(c && typeof c.id === "string" && typeof c.name === "string"))
          .map((c) => ({
            id: c.id.trim(),
            name: c.name.trim(),
            gameIds: Array.isArray(c.gameIds)
              ? Array.from(new Set(c.gameIds.map((id) => normalizeId(String(id))).filter(Boolean)))
              : [],
          }))
          .filter((c) => c.id && c.name)
      : DEFAULT_COLLECTIONS;
    return { favoriteIds, collections };
  } catch {
    return { favoriteIds: [], collections: DEFAULT_COLLECTIONS };
  }
}

function writeToStorage(data: PersistedLibraryOrg): void {
  try {
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignorar errores de cuota de almacenamiento
  }
}

export interface LibraryOrganizationState extends PersistedLibraryOrg {
  toggleFavorite: (gameId: string) => void;
  createCollection: (name: string) => LibraryCollection | null;
  deleteCollection: (collectionId: string) => void;
  toggleGameInCollection: (collectionId: string, gameId: string) => void;
}

const initial = readFromStorage();

export const useLibraryOrganizationStore = create<LibraryOrganizationState>((set, get) => ({
  ...initial,

  toggleFavorite: (gameId) => {
    const key = normalizeId(gameId);
    if (!key) return;
    const prev = get().favoriteIds;
    const exists = prev.includes(key);
    const favoriteIds = exists ? prev.filter((id) => id !== key) : [key, ...prev];
    set({ favoriteIds });
    writeToStorage({ favoriteIds, collections: get().collections });
  },

  createCollection: (name) => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const existing = get().collections.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) return existing;
    const slug =
      trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "col";
    const id = `${slug}-${Date.now().toString(36)}`;
    const created: LibraryCollection = { id, name: trimmed, gameIds: [] };
    const collections = [...get().collections, created];
    set({ collections });
    writeToStorage({ favoriteIds: get().favoriteIds, collections });
    return created;
  },

  deleteCollection: (collectionId) => {
    const collections = get().collections.filter((c) => c.id !== collectionId);
    set({ collections });
    writeToStorage({ favoriteIds: get().favoriteIds, collections });
  },

  toggleGameInCollection: (collectionId, gameId) => {
    const key = normalizeId(gameId);
    if (!key) return;
    const collections = get().collections.map((c) => {
      if (c.id !== collectionId) return c;
      const exists = c.gameIds.includes(key);
      return {
        ...c,
        gameIds: exists ? c.gameIds.filter((id) => id !== key) : [...c.gameIds, key],
      };
    });
    set({ collections });
    writeToStorage({ favoriteIds: get().favoriteIds, collections });
  },
}));

export function isGameFavorite(favoriteIds: readonly string[], gameId: string): boolean {
  return favoriteIds.includes(normalizeId(gameId));
}
