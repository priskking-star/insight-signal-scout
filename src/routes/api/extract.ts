import {createFileRoute} from '@tanstack/react-router';
export const Route=createFileRoute('/api/extract')({server:{handlers:{POST:async({request})=>{const {extractRequest}=await import('@/lib/server/extract.server');return extractRequest(request);}}}});
