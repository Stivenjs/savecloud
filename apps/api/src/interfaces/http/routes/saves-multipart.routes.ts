import type { FastifyInstance } from "fastify";
import {
  UploadUrlSchema,
  type UploadUrlBody,
  InitMultipartPartUrlsSchema,
  type InitMultipartPartUrlsBody,
  GetPartUrlsSchema,
  type GetPartUrlsBody,
  CompleteMultipartSchema,
  type CompleteMultipartBody,
  AbortMultipartSchema,
  type AbortMultipartBody,
  InitMultipartResponseSchema,
  InitMultipartWithPartUrlsResponseSchema,
  GetPartUrlsResponseSchema,
} from "@interfaces/schema/saves";
import type { CreateMultipartUploadUseCase } from "@application/use-cases/CreateMultipartUploadUseCase";
import type { CreateMultipartUploadWithPartUrlsUseCase } from "@application/use-cases/CreateMultipartUploadWithPartUrlsUseCase";
import type { GetUploadPartUrlsUseCase } from "@application/use-cases/GetUploadPartUrlsUseCase";
import type { CompleteMultipartUploadUseCase } from "@application/use-cases/CompleteMultipartUploadUseCase";
import type { AbortMultipartUploadUseCase } from "@application/use-cases/AbortMultipartUploadUseCase";
import type { ResolveCloudStorageScopeUseCase } from "@application/use-cases/ResolveCloudStorageScopeUseCase";
import { ApplicationError } from "@application/errors/ApplicationError";
import { getStorageUserIdFromRequest } from "@interfaces/http/helpers/saves-route-helpers";

function assertOwnedMultipartKey(storageUserId: string, rawKey: string): string {
  const trimmedKey = rawKey.trim();
  const expectedPrefix = `${storageUserId}/`;
  if (!trimmedKey.startsWith(expectedPrefix) || trimmedKey.includes("..") || trimmedKey.includes("\\")) {
    throw new ApplicationError("FORBIDDEN", "No tienes permiso para operar sobre esta clave multipart.");
  }
  return trimmedKey;
}

export async function registerSavesMultipartRoutes(
  app: FastifyInstance,
  deps: {
    createMultipartUploadUseCase: CreateMultipartUploadUseCase;
    createMultipartUploadWithPartUrlsUseCase: CreateMultipartUploadWithPartUrlsUseCase;
    getUploadPartUrlsUseCase: GetUploadPartUrlsUseCase;
    completeMultipartUploadUseCase: CompleteMultipartUploadUseCase;
    abortMultipartUploadUseCase: AbortMultipartUploadUseCase;
    resolveCloudStorageScopeUseCase?: ResolveCloudStorageScopeUseCase;
  }
): Promise<void> {
  app.post<{ Body: UploadUrlBody }>(
    "/saves/multipart/init",
    { schema: { body: UploadUrlSchema, response: { 200: InitMultipartResponseSchema } } },
    async (request, reply) => {
      const userId = await getStorageUserIdFromRequest(request, deps.resolveCloudStorageScopeUseCase);
      const { gameId, filename } = request.body;
      const result = await deps.createMultipartUploadUseCase.execute({
        userId,
        gameId: gameId.trim(),
        filename: filename.trim(),
      });
      return reply.send(result);
    }
  );

  app.post<{ Body: InitMultipartPartUrlsBody }>(
    "/saves/multipart/init-with-part-urls",
    { schema: { body: InitMultipartPartUrlsSchema, response: { 200: InitMultipartWithPartUrlsResponseSchema } } },
    async (request, reply) => {
      const userId = await getStorageUserIdFromRequest(request, deps.resolveCloudStorageScopeUseCase);
      const { gameId, filename, partCount } = request.body;
      const result = await deps.createMultipartUploadWithPartUrlsUseCase.execute({
        userId,
        gameId: gameId.trim(),
        filename: filename.trim(),
        partCount,
      });
      return reply.send({
        ...result,
        partUrls: result.partUrls.map((part) => ({
          partNumber: part.partNumber,
          url: part.url,
          uploadUrl: part.uploadUrl ?? part.url,
        })),
      });
    }
  );

  app.post<{ Body: GetPartUrlsBody }>(
    "/saves/multipart/part-urls",
    { schema: { body: GetPartUrlsSchema, response: { 200: GetPartUrlsResponseSchema } } },
    async (request, reply) => {
      const storageUserId = await getStorageUserIdFromRequest(request, deps.resolveCloudStorageScopeUseCase);
      const { key, uploadId, partNumbers } = request.body;
      const ownedKey = assertOwnedMultipartKey(storageUserId, key);
      const result = await deps.getUploadPartUrlsUseCase.execute({
        key: ownedKey,
        uploadId: uploadId.trim(),
        partNumbers,
      });
      return reply.send({
        partUrls: result.partUrls.map((part) => ({
          partNumber: part.partNumber,
          url: part.url,
          uploadUrl: part.uploadUrl ?? part.url,
        })),
      });
    }
  );

  app.post<{ Body: CompleteMultipartBody }>(
    "/saves/multipart/complete",
    { schema: { body: CompleteMultipartSchema } },
    async (request, reply) => {
      const storageUserId = await getStorageUserIdFromRequest(request, deps.resolveCloudStorageScopeUseCase);
      const { key, uploadId, parts } = request.body;
      const ownedKey = assertOwnedMultipartKey(storageUserId, key);
      await deps.completeMultipartUploadUseCase.execute({
        key: ownedKey,
        uploadId: uploadId.trim(),
        parts: parts.map((part) => ({ partNumber: part.partNumber, etag: part.etag.trim() })),
      });
      return reply.status(204).send();
    }
  );

  app.post<{ Body: AbortMultipartBody }>(
    "/saves/multipart/abort",
    { schema: { body: AbortMultipartSchema } },
    async (request, reply) => {
      const storageUserId = await getStorageUserIdFromRequest(request, deps.resolveCloudStorageScopeUseCase);
      const { key, uploadId } = request.body;
      const ownedKey = assertOwnedMultipartKey(storageUserId, key);
      await deps.abortMultipartUploadUseCase.execute({ key: ownedKey, uploadId: uploadId.trim() });
      return reply.status(204).send();
    }
  );
}
