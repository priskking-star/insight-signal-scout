import { z } from 'zod';
export const MAX_CONTENT_CHARS = 200_000;
export const MAX_QUESTION_CHARS = 4_000;
export const AnalysisInput = z.object({
 conversationId: z.string().uuid().nullable(), content: z.string().max(MAX_CONTENT_CHARS),
 question: z.string().trim().min(1).max(MAX_QUESTION_CHARS), fileName: z.string().max(200).nullable(),
});
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const TEXT_EXTENSIONS = ['txt','md','csv','json','js','ts','tsx','jsx','py','java','c','cpp','cs','go','rb','php','html','css','sql','xml','yaml','yml','rs','swift','kt','sh'];
export function fileValidation(name: string, size: number): string | null {
 if (!size) return 'The file is empty.';
 if (size > MAX_FILE_BYTES) return 'File is larger than 5 MB.';
 const ext = (name.split('.').pop() ?? '').toLowerCase();
 if (ext !== 'pdf' && !TEXT_EXTENSIONS.includes(ext)) return 'Unsupported file type. Use PDF, TXT, MD, CSV, JSON or source code files.';
 return null;
}
export function canUseConversation(ownerId: string, callerId: string) { return ownerId === callerId; }
export function hasDailyAllowance(used: number, limit: number) { return used < limit; }
