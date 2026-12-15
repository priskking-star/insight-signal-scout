import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireAdmin } from './server/session.server';

const Stats=z.object({accounts:z.number(),otp:z.object({sent:z.number(),verified:z.number(),failed:z.number(),sent24h:z.number(),registrations:z.number()}),ai:z.object({requests7d:z.number(),requests24h:z.number(),tokens7d:z.number()})});
export const adminOverview=createServerFn({method:'GET'})
 .inputValidator((d)=>z.object({offset:z.number().int().min(0).default(0)}).parse(d??{}))
 .handler(async({data})=>{
  await requireAdmin();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const [users,errors,settings,stats]=await Promise.all([
   supabaseAdmin.from('app_users').select('id,phone_e164,country_code,display_name,status,daily_limit,created_at,last_login_at').order('created_at',{ascending:false}).order('id',{ascending:false}).range(data.offset,data.offset+49),
   supabaseAdmin.from('system_errors').select('id,source,message,created_at').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(50),
   supabaseAdmin.from('app_settings').select('default_daily_limit,registrations_open').eq('id',1).single(),
   supabaseAdmin.rpc('admin_statistics'),
  ]);
  for(const r of [users,errors,settings,stats])if(r.error)throw new Error('Could not load administrative data.');
  const totals=Stats.parse(stats.data);
  const {data:usage,error}=await supabaseAdmin.rpc('admin_account_usage',{p_user_ids:(users.data??[]).map(u=>u.id)});if(error)throw error;
  const byUser=new Map((usage??[]).map(u=>[u.user_id,u.requests7d]));
  return {...totals,users:(users.data??[]).map(u=>({...u,requests7d:byUser.get(u.id)??0})),errors:errors.data??[],settings:settings.data??{default_daily_limit:50,registrations_open:true}};
 });
export const adminSetStatus=createServerFn({method:'POST'})
 .inputValidator((d)=>z.object({id:z.string().uuid(),status:z.enum(['active','suspended'])}).parse(d))
 .handler(async({data})=>{
  const me=await requireAdmin();if(me.id===data.id)throw new Error('You cannot suspend your own administrator account.');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {data:target,error}=await supabaseAdmin.from('app_users').update({status:data.status}).eq('id',data.id).select('id').maybeSingle();if(error)throw error;if(!target)throw new Error('Account not found.');
  if(data.status==='suspended'){const {error}=await supabaseAdmin.from('sessions').update({revoked_at:new Date().toISOString()}).eq('user_id',data.id).is('revoked_at',null);if(error)throw error;}
  return {ok:true};
 });
export const adminSetLimit=createServerFn({method:'POST'})
 .inputValidator((d)=>z.object({id:z.string().uuid(),limit:z.number().int().min(0).max(10000)}).parse(d))
 .handler(async({data})=>{await requireAdmin();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:row,error}=await supabaseAdmin.from('app_users').update({daily_limit:data.limit}).eq('id',data.id).select('id').maybeSingle();if(error)throw error;if(!row)throw new Error('Account not found.');return {ok:true};});
export const adminSetSettings=createServerFn({method:'POST'})
 .inputValidator((d)=>z.object({defaultDailyLimit:z.number().int().min(0).max(10000),registrationsOpen:z.boolean()}).parse(d))
 .handler(async({data})=>{await requireAdmin();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {error}=await supabaseAdmin.from('app_settings').update({default_daily_limit:data.defaultDailyLimit,registrations_open:data.registrationsOpen}).eq('id',1);if(error)throw error;return {ok:true};});
