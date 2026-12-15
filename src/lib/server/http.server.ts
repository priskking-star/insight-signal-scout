/** Mutating cookie-authenticated routes accept only browser same-origin requests. */
export function sameOrigin(request: Request): boolean {
 const origin = request.headers.get('origin');
 if (!origin) return false;
 try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}
export function apiError(status: number, error: string) {
 return Response.json({error}, {status,headers:{'cache-control':'no-store'}});
}
