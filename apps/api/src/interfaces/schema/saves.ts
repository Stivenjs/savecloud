import { Type, type Static } from "@sinclair/typebox";

export const SteamSeedWorkerControlSchema = Type.Object({
  paused: Type.Boolean(),
});
export type SteamSeedWorkerControlBody = Static<typeof SteamSeedWorkerControlSchema>;

export const ListBackupsQuerySchema = Type.Object({
  gameId: Type.String({ minLength: 1 }),
});
export type ListBackupsQuery = Static<typeof ListBackupsQuerySchema>;

export const BackupKeySchema = Type.Object({
  gameId: Type.String({ minLength: 1 }),
  key: Type.String({ minLength: 1 }),
});
export type BackupKeyBody = Static<typeof BackupKeySchema>;

export const RenameBackupSchema = Type.Object({
  gameId: Type.String({ minLength: 1 }),
  key: Type.String({ minLength: 1 }),
  newFilename: Type.String({ minLength: 1 }),
});
export type RenameBackupBody = Static<typeof RenameBackupSchema>;

export const GameIdOnlySchema = Type.Object({
  gameId: Type.String({ minLength: 1 }),
  permanent: Type.Optional(Type.Boolean()),
});
export type GameIdOnlyBody = Static<typeof GameIdOnlySchema>;

export const RenameGameSchema = Type.Object({
  oldGameId: Type.String({ minLength: 1 }),
  newGameId: Type.String({ minLength: 1 }),
});
export type RenameGameBody = Static<typeof RenameGameSchema>;

export const UploadUrlSchema = Type.Object({
  gameId: Type.String({ minLength: 1 }),
  filename: Type.String({ minLength: 1 }),
});
export type UploadUrlBody = Static<typeof UploadUrlSchema>;

export const UploadUrlsBatchSchema = Type.Object({
  items: Type.Array(
    Type.Object({
      gameId: Type.String({ minLength: 1 }),
      filename: Type.String({ minLength: 1 }),
    }),
    { minItems: 1, maxItems: 500 }
  ),
});
export type UploadUrlsBatchBody = Static<typeof UploadUrlsBatchSchema>;

export const DownloadUrlSchema = Type.Object({
  gameId: Type.String({ minLength: 1 }),
  key: Type.Optional(Type.String({ minLength: 1 })),
  backupKey: Type.Optional(Type.String({ minLength: 1 })),
  range: Type.Optional(
    Type.Object({
      start: Type.Integer({ minimum: 0 }),
      end: Type.Integer({ minimum: 0 }),
    })
  ),
});
export type DownloadUrlBody = Static<typeof DownloadUrlSchema>;

export const DownloadUrlsBatchSchema = Type.Object({
  items: Type.Array(
    Type.Object({
      gameId: Type.String({ minLength: 1 }),
      key: Type.String({ minLength: 1 }),
    }),
    { minItems: 1, maxItems: 500 }
  ),
});
export type DownloadUrlsBatchBody = Static<typeof DownloadUrlsBatchSchema>;

export const InitMultipartPartUrlsSchema = Type.Object({
  gameId: Type.String({ minLength: 1 }),
  filename: Type.String({ minLength: 1 }),
  partCount: Type.Integer({ minimum: 1, maximum: 200 }),
});
export type InitMultipartPartUrlsBody = Static<typeof InitMultipartPartUrlsSchema>;

export const GetPartUrlsSchema = Type.Object({
  key: Type.String({ minLength: 1 }),
  uploadId: Type.String({ minLength: 1 }),
  partNumbers: Type.Array(Type.Integer({ minimum: 1, maximum: 10000 }), { minItems: 1, maxItems: 200 }),
});
export type GetPartUrlsBody = Static<typeof GetPartUrlsSchema>;

export const CompleteMultipartSchema = Type.Object({
  key: Type.String({ minLength: 1 }),
  uploadId: Type.String({ minLength: 1 }),
  parts: Type.Array(
    Type.Object({
      partNumber: Type.Integer({ minimum: 1 }),
      etag: Type.String({ minLength: 1 }),
    }),
    { minItems: 1 }
  ),
});
export type CompleteMultipartBody = Static<typeof CompleteMultipartSchema>;

export const AbortMultipartSchema = Type.Object({
  key: Type.String({ minLength: 1 }),
  uploadId: Type.String({ minLength: 1 }),
});
export type AbortMultipartBody = Static<typeof AbortMultipartSchema>;

export const SteamSeedManifestUploadUrlSchema = Type.Object({
  partIndex: Type.Integer({ minimum: 0 }),
});
export type SteamSeedManifestUploadUrlBody = Static<typeof SteamSeedManifestUploadUrlSchema>;

export const SteamSeedBatchDownloadUrlSchema = Type.Object({
  key: Type.Optional(Type.String({ minLength: 1 })),
  keys: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { minItems: 1, maxItems: 500 })),
});
export type SteamSeedBatchDownloadUrlBody = Static<typeof SteamSeedBatchDownloadUrlSchema>;

export const SteamSeedBatchesQuerySchema = Type.Object({
  maxKeys: Type.Optional(Type.Integer({ minimum: 1, maximum: 1000 })),
  cursor: Type.Optional(Type.String({ minLength: 1 })),
  startAfter: Type.Optional(Type.String({ minLength: 1 })),
});
export type SteamSeedBatchesQuery = Static<typeof SteamSeedBatchesQuerySchema>;

export const GameSaveResponseSchema = Type.Object({
  gameId: Type.String(),
  key: Type.String(),
  filename: Type.String(),
  lastModified: Type.String(),
  size: Type.Optional(Type.Number()),
});
export const ListSavesResponseSchema = Type.Array(GameSaveResponseSchema);
export type ListSavesResponse = Static<typeof ListSavesResponseSchema>;

export const GameSummaryItemResponseSchema = Type.Object({
  gameId: Type.String(),
  fileCount: Type.Integer(),
  totalSizeBytes: Type.Integer(),
  lastModified: Type.Union([Type.String(), Type.Null()]),
});
export const GameSummaryResponseSchema = Type.Array(GameSummaryItemResponseSchema);
export type GameSummaryResponse = Static<typeof GameSummaryResponseSchema>;

export const ErrorResponseSchema = Type.Object({
  error: Type.String(),
  message: Type.String(),
  code: Type.Optional(Type.String()),
});
export type ErrorResponse = Static<typeof ErrorResponseSchema>;

export const UploadUrlResponseSchema = Type.Object({
  uploadUrl: Type.String(),
  key: Type.String(),
});
export type UploadUrlResponse = Static<typeof UploadUrlResponseSchema>;

export const UploadUrlsBatchItemResponseSchema = Type.Object({
  uploadUrl: Type.String(),
  key: Type.String(),
  gameId: Type.String(),
  filename: Type.String(),
});

export const UploadUrlsBatchResponseSchema = Type.Object({
  urls: Type.Array(UploadUrlsBatchItemResponseSchema),
});
export type UploadUrlsBatchResponse = Static<typeof UploadUrlsBatchResponseSchema>;

export const DownloadUrlResponseSchema = Type.Object({
  downloadUrl: Type.String(),
  key: Type.Optional(Type.String()),
});
export type DownloadUrlResponse = Static<typeof DownloadUrlResponseSchema>;

export const DownloadUrlsBatchItemResponseSchema = Type.Object({
  downloadUrl: Type.String(),
  gameId: Type.String(),
  key: Type.String(),
});

export const DownloadUrlsBatchResponseSchema = Type.Object({
  urls: Type.Array(DownloadUrlsBatchItemResponseSchema),
});
export type DownloadUrlsBatchResponse = Static<typeof DownloadUrlsBatchResponseSchema>;

export const BackupItemResponseSchema = Type.Object({
  key: Type.String(),
  lastModified: Type.String(),
  size: Type.Optional(Type.Number()),
  filename: Type.String(),
});

export const ListBackupsResponseSchema = Type.Object({
  backups: Type.Array(BackupItemResponseSchema),
});
export type ListBackupsResponse = Static<typeof ListBackupsResponseSchema>;

export const InitMultipartResponseSchema = Type.Object({
  uploadId: Type.String(),
  key: Type.String(),
});
export type InitMultipartResponse = Static<typeof InitMultipartResponseSchema>;

export const MultipartPartUrlItemSchema = Type.Object({
  partNumber: Type.Integer(),
  url: Type.Optional(Type.String()),
  uploadUrl: Type.Optional(Type.String()),
});

export const InitMultipartWithPartUrlsResponseSchema = Type.Object({
  uploadId: Type.String(),
  key: Type.String(),
  partUrls: Type.Array(MultipartPartUrlItemSchema),
});
export type InitMultipartWithPartUrlsResponse = Static<typeof InitMultipartWithPartUrlsResponseSchema>;

export const GetPartUrlsResponseSchema = Type.Object({
  partUrls: Type.Array(MultipartPartUrlItemSchema),
});
export type GetPartUrlsResponse = Static<typeof GetPartUrlsResponseSchema>;

export const CompleteMultipartResponseSchema = Type.Object({
  key: Type.String(),
  location: Type.Optional(Type.String()),
});
export type CompleteMultipartResponse = Static<typeof CompleteMultipartResponseSchema>;
