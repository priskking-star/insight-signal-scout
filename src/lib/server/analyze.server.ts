import { streamResponse, GatewayError } from '@lovable.dev/ai-gateway';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { currentUser, logError } from './session.server';
import { SYSTEM_PROMPT } from './ai.server';
import { AnalysisInput } from '../analysis';
import { sameOrigin, apiError } from './http.server';

export async function analyzeRequest(request: Request) {
 if (!sameOrigin(request)) return apiError(403,'Forbidden');
 const user=await currentUser(); if(!user)return apiError(401,'Please sign in again.');
 const length=Number(request.headers.get('content-length') ?? '0');
 if(length>1_500_000)return apiError(413,'Your material is too large.');
 const raw=await request.text();if(raw.length>1_500_000)return apiError(413,'Your material is too large.');
 let payload:unknown;try{payload=JSON.parse(raw);}catch{return apiError(400,'Invalid analysis request.');}
 const parsed=AnalysisInput.safeParse(payload);if(!parsed.success)return apiError(400,'Enter a question and keep your material below 200,000 characters.');
 const b=parsed.data;
 let convId=b.conversationId;
 const history:{role:'user'|'assistant';content:string}[]=[];
 if(convId){
  const {data:c,error}=await supabaseAdmin.from('conversations').select('id').eq('id',convId).eq('user_id',user.id).maybeSingle();
  if(error)throw error;if(!c)return apiError(404,'Conversation not found.');
  const {data:msgs,error:msgError}=await supabaseAdmin.from('messages').select('role,content').eq('conversation_id',convId).eq('user_id',user.id).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(20);
  if(msgError)throw msgError;
  for(const m of (msgs ?? []).reverse())history.push({role:m.role==='assistant'?'assistant':'user',content:m.content});
 }
 // Business quota, not a custom anti-automation limiter. Database row lock prevents races.
 const {data:usageId,error:quotaError}=await supabaseAdmin.rpc('reserve_analysis_usage',{p_user_id:user.id});
 if(quotaError)throw quotaError;if(!usageId)return apiError(429,`Daily allowance of ${user.daily_limit} analyses reached. Try again later.`);
 if(!convId){const {data:c,error}=await supabaseAdmin.from('conversations').insert({user_id:user.id,title:b.question.slice(0,80),content:b.content,file_name:b.fileName}).select('id').single();if(error)throw error;convId=c.id;}
 else{const {error}=await supabaseAdmin.from('conversations').update({content:b.content,file_name:b.fileName,updated_at:new Date().toISOString()}).eq('id',convId).eq('user_id',user.id);if(error)throw error;}
 const {data:questionRow,error:qError}=await supabaseAdmin.from('messages').insert({conversation_id:convId,user_id:user.id,role:'user',content:b.question}).select('id').single();if(qError)throw qError;
 const cid=convId;
 const input=[...history,{role:'user' as const,content:`SOURCE MATERIAL${b.fileName ? ` (file: ${b.fileName})`:''}:\n<<<\n${b.content || '(none supplied)'}\n>>>\n\nQUESTION: ${b.question}`}];
 const enc=new TextEncoder();
 const stream=new ReadableStream<Uint8Array>({async start(controller){
  let connected=true;
  const send=(event:object)=>{if(connected){try{controller.enqueue(enc.encode(JSON.stringify(event)+'\n'));}catch{connected=false;}}};
  send({type:'meta',conversationId:cid,questionId:questionRow.id});
  let full='',inputTokens=0,outputTokens=0,completed=false;
  try{
   const events=await streamResponse({model:'openai/gpt-6.1-sol',instructions:SYSTEM_PROMPT,input});
   for await(const ev of events){
    if(ev.type==='response.output_text.delta'){full+=ev.delta;send({type:'delta',text:ev.delta});}
    else if(ev.type==='response.refusal.delta'){full+=ev.delta;send({type:'delta',text:ev.delta});}
    else if(ev.type==='response.completed'){completed=true;inputTokens=ev.response.usage?.input_tokens ?? 0;outputTokens=ev.response.usage?.output_tokens ?? 0;}
    // The SDK throws GatewayError for error and response.failed frames.
    else if(ev.type==='response.incomplete'){throw new Error('AI response did not complete.');}
   }
   if(!completed||!full.trim())throw new Error('No completed answer received.');
   const {data:m,error}=await supabaseAdmin.from('messages').insert({conversation_id:cid,user_id:user.id,role:'assistant',content:full}).select('id').single();if(error)throw error;
   const {error:usageError}=await supabaseAdmin.from('ai_usage').update({input_tokens:inputTokens,output_tokens:outputTokens}).eq('id',usageId);if(usageError)throw usageError;
   send({type:'done',messageId:m.id});
  }catch(e){
   // Never log supplied content, prompts or response payloads into administrator-visible logs.
   await logError('ai',e instanceof GatewayError?`Gateway ${e.code}; HTTP ${e.httpStatus ?? 'unknown'}`:'Analysis execution failed');
   if(full){await supabaseAdmin.from('messages').insert({conversation_id:cid,user_id:user.id,role:'assistant',content:full+'\n\n[Analysis interrupted. This is a partial response.]'});}
   const error=e instanceof GatewayError&&e.httpStatus===402?'AI credits are exhausted. Please contact the site owner.':e instanceof GatewayError&&e.httpStatus===429?'The AI service is busy. Please try again later.':'The analysis could not finish. Your question and partial answer have been preserved.';
   send({type:'error',error});
  }
  if(connected){try{controller.close();}catch{}}
 }});
 return new Response(stream,{headers:{'content-type':'application/x-ndjson','cache-control':'no-store'}});
}
