import { completionInput } from "@chrona-org/provider-kit/drivers/pi/configuration-schema";
export { completionInput };
import { z } from "zod";
import { worktreeArgs, worktreeResult } from "@chrona-org/provider-kit/transport/workspace";
import { runtimeStartSchema, runtimeOperationSchema, runtimeOutcomeSchema, runtimeHealthSchema, runtimeCompletionSchema, runtimeTranscriptSchema, agentInspectOutput, providerInspectInput, providerNativeInput, providerNativeOutput, THINKING_LEVELS } from "@chrona-org/provider-kit/contracts";
import { configureInput, configureOutput, modelsInput, modelsOutput, modelSchema } from "./configuration";
export const runOptionsSchema = z.object({ model: modelSchema.optional(), thinking: z.enum(THINKING_LEVELS).optional(), chronaRestrictedDelegation: z.literal(true).optional() }).strict();
export const transcriptPageSchema = z.object({
  items: runtimeTranscriptSchema, nextCursor: z.string().max(16384).nullable(),
  gaps: z.array(z.object({ file: z.string().max(8192), offset: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(), reason: z.enum(["record_too_large", "item_too_large", "malformed_record"]), item: z.number().int().nonnegative().optional() }).strict()).max(300),
}).strict();
export const settingsInput = z.strictObject({ action: z.enum(["read", "write"]).default("read"), values: z.strictObject({ profile: z.string().optional(), model: z.string().optional(), thinking: z.enum(["", ...THINKING_LEVELS]).optional() }).optional() });
const settingsOutput = z.object({ version: z.literal(1), sections: z.array(z.looseObject({ id: z.string(), title: z.string() })), values: z.looseObject({}), banners: z.array(z.object({ tone: z.string(), text: z.string() })) });
export const toolSchemas = {
  health: [z.object({}).strict(), runtimeHealthSchema],
  start: [runtimeStartSchema.extend({ callbacks: z.string().uuid() }), runtimeOperationSchema],
  status: [runtimeOperationSchema, runtimeOperationSchema.extend({ outcome: runtimeOutcomeSchema.nullable(), failure: z.boolean(), completion: runtimeCompletionSchema.optional() })],
  inject: [runtimeOperationSchema.extend({ message: z.string().max(2 * 1024 * 1024), images: runtimeStartSchema.shape.images }), z.object({ accepted: z.literal(true) }).strict()],
  abort: [runtimeOperationSchema, z.object({ requested: z.literal(true) }).strict()],
  release: [runtimeOperationSchema, z.object({ released: z.literal(true) }).strict()],
  transcript: [z.object({ sessionDir: z.string().min(1).max(8192), limit: z.number().int().min(1).max(300), runId: z.string().min(1).max(128).optional(), page: z.literal(true).optional(), cursor: z.string().min(1).max(16384).optional() }).strict().refine(value => !value.cursor || value.page === true), z.union([runtimeTranscriptSchema, transcriptPageSchema])],
  inspect: [providerInspectInput, agentInspectOutput],
  worktree: [worktreeArgs, worktreeResult],
  native: [providerNativeInput, providerNativeOutput],
  complete: [completionInput, runtimeOperationSchema],
  settings: [settingsInput, settingsOutput],
  configure: [configureInput, configureOutput], models: [modelsInput, modelsOutput],
} as const;
export type ToolName = keyof typeof toolSchemas;
export const isTool = (name: string): name is ToolName => Object.hasOwn(toolSchemas, name);
