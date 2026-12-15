import { createFileRoute } from '@tanstack/react-router';
export const Route=createFileRoute('/api/analyze')({server:{handlers:{POST:async({request})=>{const {analyzeRequest}=await import('@/lib/server/analyze.server');return analyzeRequest(request);}}}});
