import { createFileRoute, redirect } from '@tanstack/react-router';
import { AuthForm } from '@/components/veritas/auth-form';
import { getMe } from '@/lib/auth.functions';
import { pageHead } from '@/lib/head';
export const Route=createFileRoute('/register')({head:()=>pageHead('Create account','Join Veritas AI with international phone verification.'),beforeLoad:async()=>{if(await getMe())throw redirect({to:'/workspace',search:{}});},component:()=> <AuthForm purpose="register"/>});
