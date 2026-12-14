import { createFileRoute, redirect } from '@tanstack/react-router';
import { AuthForm } from '@/components/veritas/auth-form';
import { getMe } from '@/lib/auth.functions';
import { pageHead } from '@/lib/head';
export const Route=createFileRoute('/login')({head:()=>pageHead('Log in','Return to your private AI analysis workspace.'),beforeLoad:async()=>{if(await getMe())throw redirect({to:'/workspace',search:{}});},component:()=> <AuthForm purpose="login"/>});
